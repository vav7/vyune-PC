use super::{
    parse_card_from_list_item, parse_card_from_two_row, parse_track_item, pick_thumb, post_ytm,
    runs_text, ytm_context,
};
use crate::models::{ArtistShelf, MediaCard};
use reqwest::Client;
use serde_json::{json, Value};
use std::collections::HashSet;

// Some artist tabs are bound to the visitor that requested the landing page.
// Reuse the native session for both calls and every continuation.
pub(super) async fn context(client: &Client) -> Value {
    let mut context = ytm_context();
    if let Some(visitor) = super::get_visitor_data(client).await {
        context["client"]["visitorData"] = json!(visitor);
    }
    context
}

fn card(node: &Value) -> Option<MediaCard> {
    if let Some(row) = node.get("musicResponsiveListItemRenderer") {
        for kind in ["playlist", "album", "artist"] {
            if let Some(card) = parse_card_from_list_item(row, kind) {
                return Some(card);
            }
        }
        let t = parse_track_item(row, None, None, None)?;
        return Some(MediaCard {
            kind: "video".into(),
            id: t.id,
            title: t.title,
            subtitle: t.artists.join(", "),
            thumb: pick_thumb(row, 640).or(t.thumb),
            source: t.source,
        });
    }
    let item = node.get("musicTwoRowItemRenderer")?;
    if let Some(card) = parse_card_from_two_row(item, "").filter(|c| !c.kind.is_empty()) {
        return Some(card);
    }
    let title = runs_text(&item["title"]);
    if title.is_empty() {
        return None;
    }
    let watch = &item["navigationEndpoint"]["watchEndpoint"];
    let title_watch = &item["title"]["runs"][0]["navigationEndpoint"]["watchEndpoint"];
    let overlay = &item["thumbnailOverlay"]["musicItemThumbnailOverlayRenderer"]["content"]
        ["musicPlayButtonRenderer"]["playNavigationEndpoint"]["watchEndpoint"];
    let id = [watch, title_watch, overlay]
        .into_iter()
        .find_map(|endpoint| endpoint["videoId"].as_str());
    let (id, kind) = match id {
        Some(id) => (id, "video"),
        None => (watch["playlistId"].as_str()?, "playlist"),
    };
    if id.is_empty() {
        return None;
    }
    Some(MediaCard {
        kind: kind.into(),
        id: id.into(),
        title,
        subtitle: runs_text(&item["subtitle"]),
        thumb: pick_thumb(item, 640),
        source: "yt".into(),
    })
}

fn endpoint(header: &Value) -> Option<&Value> {
    let runs = header["title"]["runs"].as_array().into_iter().flatten();
    let icons = header["endIcons"].as_array().into_iter().flatten();
    runs.filter_map(|r| r.pointer("/navigationEndpoint/browseEndpoint"))
        .chain(
            ["buttonRenderer", "musicMoreContentButtonRenderer"]
                .into_iter()
                .filter_map(|key| {
                    header["moreContentButton"][key].pointer("/navigationEndpoint/browseEndpoint")
                }),
        )
        .chain(icons.flat_map(|icon| {
            ["clickCommand", "navigationEndpoint"]
                .into_iter()
                .filter_map(move |key| {
                    icon["musicNavigationButtonRenderer"][key].get("browseEndpoint")
                })
        }))
        .chain(header.pointer("/navigationEndpoint/browseEndpoint"))
        .find(|ep| ep["browseId"].as_str().is_some_and(|s| !s.is_empty()))
}

pub(super) fn parse_shelf(carousel: &Value) -> Option<ArtistShelf> {
    let header = &carousel["header"]["musicCarouselShelfBasicHeaderRenderer"];
    let title = runs_text(&header["title"]);
    let mut seen = HashSet::new();
    let items: Vec<_> = carousel["contents"]
        .as_array()?
        .iter()
        .filter_map(card)
        .filter(|item| seen.insert((item.kind.clone(), item.id.clone())))
        .collect();
    if items.is_empty() {
        return None;
    }
    let more = endpoint(header);
    let title = if title.is_empty() {
        match items[0].kind.as_str() {
            "video" => "Music Videos",
            "playlist" => "Playlists",
            "artist" => "Similar Artists",
            _ => "Releases",
        }
        .into()
    } else {
        title
    };
    Some(ArtistShelf {
        title,
        items,
        browse_id: more.and_then(|e| e["browseId"].as_str()).map(str::to_owned),
        params: more.and_then(|e| e["params"].as_str()).map(str::to_owned),
    })
}

#[derive(Default)]
struct Page {
    cards: Vec<MediaCard>,
    seen: HashSet<(String, String)>,
    next: Option<String>,
}
impl Page {
    fn visit(&mut self, node: &Value, depth: usize) {
        if depth > 24 || self.cards.len() >= 200 {
            return;
        }
        if let Some(item) = card(node) {
            if self.seen.insert((item.kind.clone(), item.id.clone())) {
                self.cards.push(item);
            }
            return;
        }
        if let Some(token) = node
            .pointer("/continuationItemRenderer/continuationEndpoint/continuationCommand/token")
            .or_else(|| node.pointer("/nextContinuationData/continuation"))
            .and_then(Value::as_str)
        {
            self.next = Some(token.into());
            return;
        }
        match node {
            Value::Object(obj) => {
                for (key, value) in obj {
                    if key != "header" && key != "menu" {
                        self.visit(value, depth + 1);
                    }
                }
            }
            Value::Array(arr) => {
                for item in arr {
                    self.visit(item, depth + 1);
                }
            }
            _ => {}
        }
    }
}

// Follow the provider's shelf-specific endpoint only when the listener expands it.
pub async fn expand(
    client: &Client,
    id: &str,
    params: Option<&str>,
) -> Result<Vec<MediaCard>, String> {
    let context = context(client).await;
    let mut request = json!({"context":context,"browseId":id});
    if let Some(p) = params {
        request["params"] = json!(p);
    }
    let mut page = Page::default();
    let mut visited = HashSet::new();
    for _ in 0..5 {
        let data = post_ytm(client, "browse", request, 5)
            .await
            .ok_or("Could not load this shelf")?;
        page.visit(&data, 0);
        let Some(token) = page.next.take() else {
            break;
        };
        if !visited.insert(token.clone()) || page.cards.len() >= 200 {
            break;
        }
        request = json!({"context":context,"continuation":token});
    }
    if page.cards.is_empty() {
        return Err("No more items available".into());
    }
    Ok(page.cards)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    #[ignore = "requires network access and a public artist channel"]
    async fn artist_catalogue_metadata() {
        let client = Client::new();
        let id = std::env::var("VY_ARTIST_TEST_ID").expect("VY_ARTIST_TEST_ID");
        let artist = super::super::get_artist_detail(&client, &id)
            .await
            .expect("artist metadata");
        assert!(!artist.top_tracks.is_empty());
        assert!(!artist.shelves.is_empty());
        for shelf in artist.shelves {
            let Some(id) = shelf.browse_id else {
                continue;
            };
            let more = expand(&client, &id, shelf.params.as_deref())
                .await
                .expect(&shelf.title);
            println!(
                "{}: {} previews, {} expanded",
                shelf.title,
                shelf.items.len(),
                more.len()
            );
            assert!(more
                .iter()
                .all(|card| !card.id.is_empty() && !card.title.is_empty()));
        }
    }

    #[test]
    fn preserves_live_video_and_continuation_target() {
        let row = json!({"musicTwoRowItemRenderer":{"title":{"runs":[{"text":"Session"}]},"navigationEndpoint":{"watchEndpoint":{"videoId":"abc"}}}});
        let shelf = json!({"header":{"musicCarouselShelfBasicHeaderRenderer":{"title":{"runs":[{"text":"Live performances"}]},"endIcons":[{"musicNavigationButtonRenderer":{"clickCommand":{"browseEndpoint":{"browseId":"more","params":"live"}}}}]}},"contents":[row,row]});
        let s = parse_shelf(&shelf).unwrap();
        assert_eq!(s.items.len(), 1);
        assert_eq!(s.items[0].kind, "video");
        assert_eq!(s.browse_id.as_deref(), Some("more"));
        assert_eq!(s.params.as_deref(), Some("live"));
    }
    #[test]
    fn keeps_playlist_and_video_targets_separate() {
        let mut page = Page::default();
        page.visit(&json!({"contents":[
            {"musicTwoRowItemRenderer":{"title":{"runs":[{"text":"Collection"}]},"navigationEndpoint":{"browseEndpoint":{"browseId":"VLsample"}}}},
            {"musicTwoRowItemRenderer":{"title":{"runs":[{"text":"Performance","navigationEndpoint":{"watchEndpoint":{"videoId":"sample"}}}]}}},
            {"continuationItemRenderer":{"continuationEndpoint":{"continuationCommand":{"token":"next"}}}}
        ]}),0);
        assert_eq!(page.cards.len(), 2);
        assert_eq!(page.cards[0].kind, "playlist");
        assert_eq!(page.cards[1].kind, "video");
        assert_eq!(page.next.as_deref(), Some("next"));
    }
}

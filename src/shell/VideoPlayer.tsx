import { Show } from 'solid-js';
import { ArrowDown, ExternalLink, RotateCw } from 'lucide-solid';
import { playerStore as p } from '@/store/player';
import { ToolButton } from '@/components/ToolButton';
import './video.css';

export function VideoPlayer(props: { id: string; title: string; subtitle?: string }) {
  const id = encodeURIComponent(props.id);
  const retry = () => {
    p.closeVideo();
    void p.playAt(p.index());
  };
  return (
    <section class="pc-stage pc-video-stage" aria-label={props.title}>
      <div class="pc-video-body">
        <header>
          <ToolButton label="Close video" action={p.closeVideo}>
            <ArrowDown size={20} />
          </ToolButton>
          <div>
            <h1>{props.title}</h1>
            <Show when={p.current()?.id === props.id && p.status() === 'error'}>
              <p>Audio unavailable · Video player</p>
            </Show>
            <Show when={props.subtitle}>
              <p>{props.subtitle}</p>
            </Show>
          </div>
          <Show when={p.current()?.id === props.id && p.status() === 'error'}>
            <button class="pc-video-retry" onClick={retry}>
              <RotateCw size={16} /> Retry audio
            </button>
          </Show>
          <a
            href={'https://www.youtube.com/watch?v=' + id}
            target="_blank"
            rel="noopener"
            aria-label="Open on YouTube"
          >
            <ExternalLink size={18} />
          </a>
        </header>
        <iframe
          title={props.title}
          src={'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&playsinline=1&rel=0'}
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          allowfullscreen
        />
      </div>
    </section>
  );
}

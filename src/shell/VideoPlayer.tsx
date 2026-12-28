import { onCleanup, onMount } from 'solid-js';
import { ExternalLink, X } from 'lucide-solid';
import { playerStore } from '@/store/player';
import './video.css';

export function VideoPlayer(props: { id: string; title: string }) {
  let dialog!: HTMLDialogElement;
  const id = encodeURIComponent(props.id);
  onMount(() => {
    dialog.showModal();
    onCleanup(() => dialog.close());
  });
  return (
    <dialog
      ref={dialog}
      aria-label={props.title}
      class="pc-video-dialog"
      onCancel={playerStore.closeVideo}
      onClick={(event) => {
        if (event.target === dialog) playerStore.closeVideo();
      }}
    >
      <header>
        <strong>{props.title}</strong>
        <a href={'https://www.youtube.com/watch?v=' + id} target="_blank" rel="noopener">
          YouTube <ExternalLink size={15} />
        </a>
        <button autofocus aria-label="Close video" onClick={playerStore.closeVideo}>
          <X size={19} />
        </button>
      </header>
      <iframe
        title={props.title}
        src={'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&playsinline=1&rel=0'}
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        allowfullscreen
      />
    </dialog>
  );
}

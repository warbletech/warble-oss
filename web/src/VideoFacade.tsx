/**
 * Lazy YouTube facade. Shows a local poster image and a play button; the
 * youtube-nocookie iframe is only created after the visitor clicks, so no
 * third-party request happens on page load. Renders nothing when the video
 * ID is empty or not a valid YouTube ID.
 */
import { useState } from "react";
import { Play } from "lucide-react";

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

export function isValidVideoId(id: string | undefined | null): id is string {
  return typeof id === "string" && YOUTUBE_ID.test(id.trim());
}

export function embedUrl(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id.trim())}?autoplay=1&rel=0`;
}

type Props = { videoId: string; title: string; poster: string };

export default function VideoFacade({ videoId, title, poster }: Props) {
  const [playing, setPlaying] = useState(false);
  if (!isValidVideoId(videoId)) return null;

  return (
    <div className="relative w-full aspect-video rounded-2xl overflow-hidden border border-[#1a2540] bg-[#0c1120]">
      {playing ? (
        <iframe
          src={embedUrl(videoId)}
          title={title}
          className="absolute inset-0 w-full h-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          aria-label={`Play video: ${title}`}
          className="group absolute inset-0 w-full h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4f8ef7] focus-visible:ring-offset-2 focus-visible:ring-offset-[#050810]"
        >
          <img
            src={poster}
            alt=""
            width={1280}
            height={720}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex items-center gap-2 px-5 py-3 rounded-xl bg-[#050810]/85 border border-[#4f8ef7]/40 text-white text-sm font-semibold group-hover:bg-[#4f8ef7] group-hover:text-[#050810] transition-colors">
              <Play className="w-4 h-4" aria-hidden="true" /> Play video
            </span>
          </span>
        </button>
      )}
    </div>
  );
}

/**
 * TechVox episode section. Driven by FINOPS_VIDEO_ID and FINOPS_VIDEO_PUBLIC
 * in siteConfig.ts. While the public flag is false, or the ID is empty, the
 * whole section, heading included, renders nothing.
 */
import { Play } from "lucide-react";
import VideoFacade, { isValidVideoId } from "./VideoFacade";
import { FINOPS_VIDEO_ID, FINOPS_VIDEO_POSTER, FINOPS_VIDEO_PUBLIC, FINOPS_VIDEO_TITLE } from "./siteConfig";

type Props = { videoId?: string; isPublic?: boolean };

export default function VideoSection({
  videoId = FINOPS_VIDEO_ID,
  isPublic = FINOPS_VIDEO_PUBLIC,
}: Props) {
  if (!isPublic || !isValidVideoId(videoId)) return null;
  return (
    <section id="video" aria-labelledby="video-heading" className="py-24 px-6 border-b border-[#1a2540]">
      <div className="max-w-4xl mx-auto">
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#1a2540] text-[10px] font-mono text-[#7a8aa8] mb-5 uppercase tracking-widest">
            <Play className="w-3 h-3" aria-hidden="true" /> TechVox By Warble Engineering
          </div>
          <h2 id="video-heading" className="text-3xl sm:text-4xl font-black text-white mb-3">Watch the walkthrough.</h2>
          <p className="text-[#7a8aa8] text-sm max-w-xl mx-auto">
            Data programming, the confidence-scored schema, gated execution, semantic routing and Expert RL, in about four minutes.
          </p>
        </div>
        <VideoFacade videoId={videoId} title={FINOPS_VIDEO_TITLE} poster={FINOPS_VIDEO_POSTER} />
      </div>
    </section>
  );
}

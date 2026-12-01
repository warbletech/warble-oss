/**
 * Site-wide settings that change without a redesign.
 *
 * FINOPS_VIDEO_ID: the YouTube ID of the TechVox FinOps agents episode.
 * FINOPS_VIDEO_PUBLIC: leave false until Avinash says the video is public.
 * While it is false the video section renders nothing, even if the ID is set.
 * Turning the section on later is a one-line change of this flag to true.
 */
export const FINOPS_VIDEO_ID = "AviZN3BCebw";

export const FINOPS_VIDEO_PUBLIC = false;

export const FINOPS_VIDEO_TITLE =
  "Your FinOps agent is drowning: data programming + confidence scores | TechVox";

export const FINOPS_VIDEO_POSTER = "/video/finops-agents-thumbnail.jpg";

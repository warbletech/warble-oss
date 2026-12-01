import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import VideoFacade, { embedUrl, isValidVideoId } from "./VideoFacade";
import VideoSection from "./VideoSection";
import { FINOPS_VIDEO_ID } from "./siteConfig";

const TITLE = "Example title";
const POSTER = "/video/finops-agents-thumbnail.jpg";
// A syntactically valid 11-character ID used only by these tests; it is not the real video.
const TEST_ID = "AAAAAAAAAAA";

describe("VideoFacade, empty ID", () => {
  it("renders nothing", () => {
    expect(renderToStaticMarkup(<VideoFacade videoId="" title={TITLE} poster={POSTER} />)).toBe("");
  });
  it("renders nothing for a malformed ID", () => {
    expect(renderToStaticMarkup(<VideoFacade videoId="not a video" title={TITLE} poster={POSTER} />)).toBe("");
  });
  it("leaves the whole video section out of the page", () => {
    expect(renderToStaticMarkup(<VideoSection videoId="" />)).toBe("");
  });
  it("ships with an empty production ID", () => {
    expect(FINOPS_VIDEO_ID).toBe("");
  });
});

describe("VideoFacade, ID set", () => {
  const html = renderToStaticMarkup(<VideoFacade videoId={TEST_ID} title={TITLE} poster={POSTER} />);
  it("shows the local poster and a labelled play button", () => {
    expect(html).toContain(`src="${POSTER}"`);
    expect(html).toContain(`aria-label="Play video: ${TITLE}"`);
    expect(html).toContain('type="button"');
  });
  it("does not load the iframe before a click", () => {
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("youtube");
  });
  it("renders the section with a heading when set", () => {
    const section = renderToStaticMarkup(<VideoSection videoId={TEST_ID} />);
    expect(section).toContain('id="video"');
    expect(section).toContain("<h2");
  });
  it("builds a youtube-nocookie embed URL", () => {
    expect(embedUrl(TEST_ID)).toBe(`https://www.youtube-nocookie.com/embed/${TEST_ID}?autoplay=1&rel=0`);
    expect(isValidVideoId(TEST_ID)).toBe(true);
    expect(isValidVideoId("")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import VideoFacade, { embedUrl, isValidVideoId } from "./VideoFacade";
import VideoSection from "./VideoSection";
import { FINOPS_VIDEO_ID, FINOPS_VIDEO_PUBLIC } from "./siteConfig";

const TITLE = "Example title";
const POSTER = "/video/finops-agents-thumbnail.jpg";
// A syntactically valid 11-character ID used only by these tests; it is not the real video.
const TEST_ID = "AAAAAAAAAAA";

describe("production config", () => {
  it("ships with the TechVox ID set and the public flag off", () => {
    expect(FINOPS_VIDEO_ID).toBe("AviZN3BCebw");
    expect(FINOPS_VIDEO_PUBLIC).toBe(false);
  });
  it("renders nothing on the page while the public flag is off", () => {
    expect(renderToStaticMarkup(<VideoSection />)).toBe("");
  });
});

describe("VideoSection, ID set and flag false", () => {
  it("renders nothing", () => {
    expect(renderToStaticMarkup(<VideoSection videoId={TEST_ID} isPublic={false} />)).toBe("");
  });
});

describe("VideoSection, ID set and flag true", () => {
  const html = renderToStaticMarkup(<VideoSection videoId={TEST_ID} isPublic={true} />);
  it("renders the section with a heading and the facade", () => {
    expect(html).toContain('id="video"');
    expect(html).toContain("<h2");
    expect(html).toContain(`src="${POSTER}"`);
    expect(html).toContain("Play video:");
  });
  it("does not load the iframe before a click", () => {
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("youtube");
  });
});

describe("VideoFacade, empty or malformed ID", () => {
  it("renders nothing", () => {
    expect(renderToStaticMarkup(<VideoFacade videoId="" title={TITLE} poster={POSTER} />)).toBe("");
  });
  it("renders nothing for a malformed ID", () => {
    expect(renderToStaticMarkup(<VideoFacade videoId="not a video" title={TITLE} poster={POSTER} />)).toBe("");
  });
  it("leaves the whole video section out even if the flag is true", () => {
    expect(renderToStaticMarkup(<VideoSection videoId="" isPublic={true} />)).toBe("");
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
  it("builds a youtube-nocookie embed URL", () => {
    expect(embedUrl(TEST_ID)).toBe(`https://www.youtube-nocookie.com/embed/${TEST_ID}?autoplay=1&rel=0`);
    expect(isValidVideoId(TEST_ID)).toBe(true);
    expect(isValidVideoId("")).toBe(false);
  });
});

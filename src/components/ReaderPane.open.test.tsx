// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { MemoryRouter } from "react-router-dom";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { enT } from "../test/enI18nMock";

const kids = { enabled: false, codeSet: true, checked: true, failed: false, refresh: vi.fn() };
vi.mock("../hooks/useKidsMode", () => ({ useKidsMode: () => kids }));

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
  convertFileSrc: (s: string) => s,
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(() => Promise.resolve(() => {})) }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: enT, i18n: { language: "en", changeLanguage: vi.fn() } }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
vi.mock("./Toast", () => ({ useToast: () => ({ addToast: vi.fn() }) }));
vi.mock("./PageViewer", () => ({
  default: ({ bookId, totalPages }: { bookId: string; totalPages: number }) => (
    <div data-testid="page-viewer">
      PageViewer:{bookId}:{totalPages}
    </div>
  ),
}));

import { ThemeProvider } from "../context/ThemeContext";
import ReaderPane from "./ReaderPane";

const baseBook = {
  id: "b1",
  title: "Test Book",
  author: "Author",
  file_path: "b1.pdf",
  cover_path: null,
  total_chapters: 10,
  added_at: 1,
  format: "pdf" as const,
  file_hash: "abc123",
  description: null,
  genres: null,
  rating: null,
  isbn: null,
  openlibrary_key: null,
  enrichment_status: null,
  series: null,
  volume: null,
  language: null,
  publisher: null,
  publish_year: null,
  is_imported: true,
  want_to_read: false,
};

beforeEach(() => {
  invokeMock.mockReset();
  class NoopObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  vi.stubGlobal("IntersectionObserver", NoopObserver);
  vi.stubGlobal("ResizeObserver", NoopObserver);
  window.matchMedia = ((q: string) => ({
    matches: false,
    media: q,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderReader(bookId: string) {
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <ReaderPane bookId={bookId} />
      </MemoryRouter>
    </ThemeProvider>,
  );
}

describe("ReaderPane book opening and page-loading error recovery", () => {
  it("surfaces a clear error and Retry button instead of hanging on 'Loading pages…' when PDF loading fails", async () => {
    let attempt = 0;
    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === "get_book") return Promise.resolve(baseBook);
      if (cmd === "get_private_mode") return Promise.resolve(false);
      if (cmd === "get_reading_progress") return Promise.resolve(null);
      if (cmd === "prepare_pdf") {
        attempt += 1;
        if (attempt === 1) {
          return Promise.reject({ kind: "Internal", message: "pdfium library not found: missing pdfium.dll" });
        }
        return Promise.resolve({ page_count: 12 });
      }
      if (cmd === "get_pdf_page_count") {
        return Promise.reject({ kind: "Internal", message: "pdfium library not found: missing pdfium.dll" });
      }
      return Promise.resolve(null);
    });

    renderReader("b1");

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByText(enT("reader.failedToLoad"))).toBeInTheDocument();
    expect(screen.getByText(enT("errors.pdfium"))).toBeInTheDocument();
    expect(screen.queryByText(enT("reader.loadingPages"))).not.toBeInTheDocument();

    // Clicking Retry re-runs initialization and opens the PDF once available.
    fireEvent.click(screen.getByRole("button", { name: enT("common.retry") }));
    expect(await screen.findByTestId("page-viewer")).toHaveTextContent("PageViewer:b1:12");
  });

  it("shows a clear error when a CBZ/CBR archive fails to read page count instead of staying on 'Loading pages…'", async () => {
    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === "get_book") return Promise.resolve({ ...baseBook, format: "cbz", file_path: "b1.cbz" });
      if (cmd === "get_comic_page_count") {
        return Promise.reject({ kind: "InvalidInput", message: "Not a valid ZIP/CBZ archive: bad header" });
      }
      return Promise.resolve(null);
    });

    renderReader("b1");

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByText(enT("errors.notZip"))).toBeInTheDocument();
    expect(screen.queryByText(enT("reader.loadingPages"))).not.toBeInTheDocument();
  });

  it("shows the missing-file dialog when a PDF book file is missing on disk", async () => {
    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === "get_book") return Promise.resolve(baseBook);
      if (cmd === "get_private_mode") return Promise.resolve(false);
      if (cmd === "get_reading_progress") return Promise.resolve(null);
      if (cmd === "prepare_pdf" || cmd === "get_pdf_page_count") {
        return Promise.reject({ kind: "NotFound", message: "Book file not found at 'C:\\Books\\missing.pdf'" });
      }
      return Promise.resolve(null);
    });

    renderReader("b1");

    expect(await screen.findByRole("dialog", { name: "File Not Found" })).toBeInTheDocument();
    expect(screen.queryByText(enT("reader.loadingPages"))).not.toBeInTheDocument();
  });

  it("shows a readable-pages error when a PDF reports 0 pages instead of hanging", async () => {
    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === "get_book") return Promise.resolve(baseBook);
      if (cmd === "get_private_mode") return Promise.resolve(false);
      if (cmd === "get_reading_progress") return Promise.resolve(null);
      if (cmd === "prepare_pdf") return Promise.resolve({ page_count: 0 });
      return Promise.resolve(null);
    });

    renderReader("b1");

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByText(enT("reader.noPagesFound"))).toBeInTheDocument();
    expect(screen.queryByText(enT("reader.loadingPages"))).not.toBeInTheDocument();
  });

  it("does not invoke get_chapter_content when opening a PDF book", async () => {
    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === "get_book") return Promise.resolve(baseBook);
      if (cmd === "get_private_mode") return Promise.resolve(false);
      if (cmd === "get_reading_progress") return Promise.resolve(null);
      if (cmd === "prepare_pdf") return Promise.resolve({ page_count: 8 });
      return Promise.resolve(null);
    });

    renderReader("b1");

    expect(await screen.findByTestId("page-viewer")).toHaveTextContent("PageViewer:b1:8");
    await waitFor(() => {
      expect(invokeMock).not.toHaveBeenCalledWith("get_chapter_content", expect.anything());
    });
  });

  it("shows a clear message when opening a MOBI book on a build without MOBI support", async () => {
    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === "get_book") return Promise.resolve({ ...baseBook, format: "mobi", file_path: "b1.mobi" });
      if (cmd === "get_toc") {
        return Promise.reject({ kind: "InvalidInput", message: "MOBI/AZW/AZW3 support is not enabled in this build" });
      }
      return Promise.resolve(null);
    });

    renderReader("b1");

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByText(enT("errors.mobiNotEnabled"))).toBeInTheDocument();
  });

  it("clears previous book error state when switching to another bookId", async () => {
    invokeMock.mockImplementation((cmd: string, args?: { bookId?: string }) => {
      if (cmd === "get_book" && args?.bookId === "bad") {
        return Promise.resolve({ ...baseBook, id: "bad" });
      }
      if (cmd === "get_book" && args?.bookId === "good") {
        return Promise.resolve({ ...baseBook, id: "good" });
      }
      if (cmd === "get_private_mode") return Promise.resolve(false);
      if (cmd === "get_reading_progress") return Promise.resolve(null);
      if (cmd === "prepare_pdf" && args?.bookId === "bad") {
        return Promise.reject({ kind: "InvalidInput", message: "failed to open PDF: damaged" });
      }
      if (cmd === "get_pdf_page_count" && args?.bookId === "bad") {
        return Promise.reject({ kind: "InvalidInput", message: "failed to open PDF: damaged" });
      }
      if (cmd === "prepare_pdf" && args?.bookId === "good") {
        return Promise.resolve({ page_count: 24 });
      }
      return Promise.resolve(null);
    });

    const { rerender } = renderReader("bad");
    expect(await screen.findByText(enT("errors.corrupt"))).toBeInTheDocument();

    rerender(
      <ThemeProvider>
        <MemoryRouter>
          <ReaderPane bookId="good" />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(await screen.findByTestId("page-viewer")).toHaveTextContent("PageViewer:good:24");
  });
});

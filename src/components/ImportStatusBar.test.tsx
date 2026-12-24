import { describe, it, expect, vi } from "vitest";
import { renderToString } from "react-dom/server";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(() => Promise.resolve(() => {})) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

import ImportStatusBar from "./ImportStatusBar";
import { useImport } from "../context/ImportContext";

vi.mock("../context/ImportContext", () => ({
  useImport: vi.fn(),
}));

const useImportMock = useImport as unknown as ReturnType<typeof vi.fn>;

describe("ImportStatusBar", () => {
  it("renders nothing when no progress is reported", () => {
    useImportMock.mockReturnValue({
      running: false,
      progress: null,
      lastCompletedAt: null,
      startFolder: vi.fn(),
      startFiles: vi.fn(),
      cancel: vi.fn(),
    });
    const html = renderToString(<ImportStatusBar />);
    expect(html).toBe("");
  });

  it("renders importing progress and a Cancel button while running", () => {
    useImportMock.mockReturnValue({
      running: true,
      progress: {
        phase: "importing",
        current: 3,
        total: 10,
        filename: "book.epub",
        imported: 2,
        duplicates: 0,
        errors: 1,
      },
      lastCompletedAt: null,
      startFolder: vi.fn(),
      startFiles: vi.fn(),
      cancel: vi.fn(),
    });
    const html = renderToString(<ImportStatusBar />);
    expect(html).toContain("library.importingProgress");
    expect(html).toContain("library.importingFile");
    expect(html).toContain("library.imported");
    expect(html).toContain("library.failed");
    expect(html).toContain("common.cancel");
  });

  it("renders skipped count when duplicates were detected", () => {
    useImportMock.mockReturnValue({
      running: true,
      progress: {
        phase: "importing",
        current: 6,
        total: 10,
        filename: "book.epub",
        imported: 4,
        duplicates: 2,
        errors: 0,
      },
      lastCompletedAt: null,
      startFolder: vi.fn(),
      startFiles: vi.fn(),
      cancel: vi.fn(),
    });
    const html = renderToString(<ImportStatusBar />);
    expect(html).toContain("library.skipped");
  });

  it("renders the done summary without a Cancel button after completion", () => {
    useImportMock.mockReturnValue({
      running: false,
      progress: {
        phase: "done",
        current: 5,
        total: 5,
        filename: "",
        imported: 5,
        duplicates: 0,
        errors: 0,
      },
      lastCompletedAt: 12345,
      startFolder: vi.fn(),
      startFiles: vi.fn(),
      cancel: vi.fn(),
    });
    const html = renderToString(<ImportStatusBar />);
    expect(html).toContain("library.importBackgroundDone");
    expect(html).not.toContain("common.cancel");
    // A clean batch has no dismiss control — it auto-clears after 4s.
    expect(html).not.toContain("common.close");
  });

  it("styles the failed count distinctly (red) on a partial batch", () => {
    useImportMock.mockReturnValue({
      running: true,
      progress: {
        phase: "importing",
        current: 8,
        total: 10,
        filename: "book.epub",
        imported: 6,
        duplicates: 0,
        errors: 2,
      },
      lastCompletedAt: null,
      startFolder: vi.fn(),
      startFiles: vi.fn(),
      cancel: vi.fn(),
    });
    const html = renderToString(<ImportStatusBar />);
    // The failed count is wrapped in a red span with a dark companion.
    expect(html).toMatch(
      /<span class="text-red-600 dark:text-red-400">[^<]*library\.failed/
    );
  });

  it("persists a done-with-errors summary with a dismiss control and red failed count", () => {
    const dismiss = vi.fn();
    useImportMock.mockReturnValue({
      running: false,
      progress: {
        phase: "done",
        current: 17,
        total: 17,
        filename: "",
        imported: 15,
        duplicates: 0,
        errors: 2,
      },
      lastCompletedAt: 12345,
      startFolder: vi.fn(),
      startFiles: vi.fn(),
      cancel: vi.fn(),
      retry: vi.fn(),
      canRetry: true,
      dismiss,
    });
    const html = renderToString(<ImportStatusBar />);
    // Summary string still present, plus a broken-out red failed count.
    expect(html).toContain("library.importBackgroundDone");
    expect(html).toMatch(
      /<span class="text-red-600 dark:text-red-400">[^<]*library\.failed/
    );
    // A dismiss control is offered (the bar persists, see ImportContext).
    expect(html).toContain("common.close");
    expect(html).not.toContain("common.cancel");
  });

  it("renders 'no supported files' message on empty terminal phase", () => {
    useImportMock.mockReturnValue({
      running: false,
      progress: {
        phase: "empty",
        current: 0,
        total: 0,
        filename: "/some/folder",
        imported: 0,
        duplicates: 0,
        errors: 0,
      },
      lastCompletedAt: null,
      startFolder: vi.fn(),
      startFiles: vi.fn(),
      cancel: vi.fn(),
    });
    const html = renderToString(<ImportStatusBar />);
    expect(html).toContain("library.noSupportedFiles");
    expect(html).not.toContain("common.cancel");
  });

  it("maps the raw backend error to friendly copy and offers Retry on the error phase", () => {
    useImportMock.mockReturnValue({
      running: false,
      progress: {
        phase: "error",
        current: 0,
        total: 0,
        filename: "IO: permission denied",
        imported: 0,
        duplicates: 0,
        errors: 0,
      },
      lastCompletedAt: null,
      startFolder: vi.fn(),
      startFiles: vi.fn(),
      cancel: vi.fn(),
      retry: vi.fn(),
      canRetry: true,
      dismiss: vi.fn(),
    });
    const html = renderToString(<ImportStatusBar />);
    // raw "permission denied" mapped to a translation key, not surfaced verbatim
    expect(html).toContain("errors.permissionDenied");
    expect(html).toContain("library.retryImport");
    expect(html).not.toContain("common.cancel");
  });

  it("hides Retry on the error phase when there is no recorded request (rehydrate path)", () => {
    useImportMock.mockReturnValue({
      running: false,
      progress: {
        phase: "error",
        current: 0,
        total: 0,
        filename: "boom",
        imported: 0,
        duplicates: 0,
        errors: 0,
      },
      lastCompletedAt: null,
      startFolder: vi.fn(),
      startFiles: vi.fn(),
      cancel: vi.fn(),
      retry: vi.fn(),
      canRetry: false,
      dismiss: vi.fn(),
    });
    const html = renderToString(<ImportStatusBar />);
    expect(html).not.toContain("library.retryImport");
    // Dismiss is still available
    expect(html).toContain("common.close");
  });

  it("renders per-file failure filenames and specific reasons when failures are present", () => {
    useImportMock.mockReturnValue({
      running: false,
      progress: {
        phase: "done",
        current: 5,
        total: 5,
        filename: "",
        imported: 0,
        duplicates: 0,
        errors: 5,
        failures: [
          {
            filename: "manual.pdf",
            path: "C:\\Books\\manual.pdf",
            kind: "Internal",
            message: "pdfium library not found: missing pdfium.dll",
          },
          {
            filename: "secret.epub",
            path: "C:\\Books\\secret.epub",
            kind: "PermissionDenied",
            message: "Cannot open file: Access is denied. (os error 5)",
          },
          {
            filename: "notes.docx",
            path: "C:\\Books\\notes.docx",
            kind: "InvalidInput",
            message: "unsupported file format: .docx",
          },
          {
            filename: "kindle.mobi",
            path: "C:\\Books\\kindle.mobi",
            kind: "InvalidInput",
            message: "MOBI/AZW/AZW3 support is not enabled in this build",
          },
          {
            filename: "sqlite.epub",
            path: "C:\\Books\\sqlite.epub",
            kind: "Database",
            message: "database is locked",
          },
        ],
      },
      lastCompletedAt: 12345,
      startFolder: vi.fn(),
      startFiles: vi.fn(),
      cancel: vi.fn(),
      retry: vi.fn(),
      canRetry: true,
      dismiss: vi.fn(),
    });
    const html = renderToString(<ImportStatusBar />);
    expect(html).toContain("manual.pdf");
    expect(html).toContain("errors.pdfium");
    expect(html).toContain("secret.epub");
    expect(html).toContain("errors.permissionDenied");
    expect(html).toContain("notes.docx");
    expect(html).toContain("errors.invalidFormat");
    expect(html).toContain("kindle.mobi");
    expect(html).toContain("errors.mobiNotEnabled");
    expect(html).toContain("sqlite.epub");
    expect(html).toContain("errors.database");
  });

  it("shows overflow count when total errors exceed reported failures", () => {
    useImportMock.mockReturnValue({
      running: false,
      progress: {
        phase: "done",
        current: 105,
        total: 105,
        filename: "",
        imported: 0,
        duplicates: 0,
        errors: 105,
        failures: [
          {
            filename: "book1.pdf",
            path: "/books/book1.pdf",
            kind: "InvalidInput",
            message: "failed to open PDF: damaged",
          },
        ],
      },
      lastCompletedAt: 12345,
      startFolder: vi.fn(),
      startFiles: vi.fn(),
      cancel: vi.fn(),
      retry: vi.fn(),
      canRetry: true,
      dismiss: vi.fn(),
    });
    const html = renderToString(<ImportStatusBar />);
    expect(html).toContain("book1.pdf");
    expect(html).toContain("errors.corrupt");
    expect(html).toContain("library.importFailureMore:{&quot;count&quot;:104}");
  });
});

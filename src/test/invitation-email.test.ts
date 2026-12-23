// @vitest-environment node
//
// Invitation email delivery. The email service is always replaced with a stand-in here:
// no test sends a real email.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  buildInvitationEmail,
  deliverInvitationEmail,
  invitationBaseUrl,
  invitationEmailReady,
  invitationLink,
  type InvitationEmail,
} from "@/lib/data/invitation-email.server";

const TOKEN = "Zk3v9Qm1Xw7Lr2Tn8Bp4Hd6Sj0Yc5Ga-_eUfIoKqMxN";
const KEY = "test-key-not-real";
const email = (over: Partial<InvitationEmail> = {}): InvitationEmail => ({
  to: "dana@example.com",
  businessName: "Mannino Construction",
  roleLabel: "Field employee",
  inviterName: "Jared Tholen",
  link: `https://hub.example.com/invite/${TOKEN}`,
  expiresAt: "2026-12-30T12:00:00Z",
  ...over,
});
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("invitation email", () => {
  const fetchMock = vi.fn<typeof fetch>();
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const sentBody = () => JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as Record<string, string>;

  beforeEach(() => {
    fetchMock.mockReset();
    logged.mockClear();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("RESEND_API_KEY", KEY);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  describe("link construction", () => {
    it("puts the token on this app's own invitation address", () => {
      expect(invitationLink("https://hub.example.com", TOKEN)).toBe(`https://hub.example.com/invite/${TOKEN}`);
      expect(invitationLink("https://hub.example.com/some/page?x=1", TOKEN)).toBe(`https://hub.example.com/invite/${TOKEN}`);
    });

    it("refuses anything that isn't a well-formed token", () => {
      expect(() => invitationLink("https://hub.example.com", "short")).toThrow();
      expect(() => invitationLink("https://hub.example.com", `${TOKEN}/../x`)).toThrow();
      expect(() => invitationLink("https://hub.example.com", `${TOKEN}?next=https://evil.example`)).toThrow();
    });

    it("on the live site, links use the address the request was served from, never a header the caller sends", () => {
      const live = { dev: false, appUrl: undefined };
      expect(invitationBaseUrl({ url: "https://hub.example.com/_serverFn/x", origin: "https://evil.example" }, live)).toBe(
        "https://hub.example.com",
      );
      expect(invitationBaseUrl({ url: "http://hub.example.com/x", origin: null }, live)).toBeNull();
      expect(invitationBaseUrl({ url: "http://localhost:8080/x", origin: "https://evil.lovable.app" }, live)).toBeNull();
    });

    it("the APP_URL setting wins when present, and must be a secure address", () => {
      const request = { url: "https://other.example.com/x", origin: null };
      expect(invitationBaseUrl(request, { dev: false, appUrl: "https://app.tholensystems.com/" })).toBe("https://app.tholensystems.com");
      expect(invitationBaseUrl(request, { dev: false, appUrl: "http://app.tholensystems.com" })).toBe("https://other.example.com");
      expect(invitationBaseUrl(request, { dev: false, appUrl: "not an address" })).toBe("https://other.example.com");
    });

    it("in the preview, the browser's address is used only for preview hosts", () => {
      const preview = { dev: true, appUrl: undefined };
      const url = "http://localhost:8080/_serverFn/x";
      expect(invitationBaseUrl({ url, origin: "https://id-preview--abc.lovable.app" }, preview)).toBe("https://id-preview--abc.lovable.app");
      expect(invitationBaseUrl({ url, origin: "https://evil.example" }, preview)).toBe("http://localhost:8080");
      expect(invitationBaseUrl({ url, origin: "https://lovable.app.evil.example" }, preview)).toBe("http://localhost:8080");
    });
  });

  describe("successful sending", () => {
    it("sends one message from the hub's address to the invited person, with everything they need", async () => {
      fetchMock.mockResolvedValue(reply(200, { id: "msg_123" }));
      expect(await deliverInvitationEmail(email())).toEqual({ sent: true });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [target, init] = fetchMock.mock.calls[0]!;
      expect(target).toBe("https://api.resend.com/emails");
      expect(init?.method).toBe("POST");
      expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${KEY}`);

      const body = sentBody();
      expect(body["from"]).toBe("Tholen Contractor Hub <no-reply@tholensystems.com>");
      expect(body["to"]).toEqual(["dana@example.com"]);
      expect(body["subject"]).toBe("You're invited to join Mannino Construction on Tholen Contractor Hub");
      for (const part of [body["text"]!, body["html"]!]) {
        expect(part).toContain(`https://hub.example.com/invite/${TOKEN}`);
        expect(part).toContain("Mannino Construction");
        expect(part).toContain("Field employee");
        expect(part).toContain("Jared Tholen");
        expect(part).toContain("expires in 7 days, on December 30, 2026");
        expect(part).toContain("dana@example.com");
        expect(part).toContain("choose Accept");
        expect(part).not.toContain(KEY);
      }
      expect(logged).not.toHaveBeenCalled();
    });

    it("treats names as text: markup and line breaks cannot change the message", () => {
      const built = buildInvitationEmail(
        email({ businessName: 'Acme <script>alert(1)</script>\r\nBcc: x@evil.example', inviterName: '"><a href="https://evil.example">x</a>' }),
      );
      expect(built.subject).not.toMatch(/[\r\n]/);
      expect(built.html).not.toContain("<script>");
      expect(built.html).not.toContain('<a href="https://evil.example"');
      expect(built.html).toContain("Acme &lt;script&gt;");
      expect(built.to).toEqual(["dana@example.com"]);
    });
  });

  describe("delivery failures", () => {
    it.each([
      ["the service is down", () => reply(500, { message: "Internal error" }), "unavailable"],
      ["too many requests", () => reply(429, { name: "rate_limit_exceeded" }), "unavailable"],
      ["the key is refused", () => reply(401, { name: "invalid_api_key" }), "rejected"],
      ["the sending domain is refused", () => reply(403, { name: "validation_error", message: "The tholensystems.com domain is not verified." }), "rejected"],
      ["an answer without a message id", () => reply(200, {}), "unavailable"],
    ] as const)("%s: reports not sent, with the reason", async (_name, response, reason) => {
      fetchMock.mockResolvedValue(response());
      expect(await deliverInvitationEmail(email())).toEqual({ sent: false, reason });
    });

    it("a network error or a timeout is reported, never thrown", async () => {
      fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
      expect(await deliverInvitationEmail(email())).toEqual({ sent: false, reason: "unavailable" });
      fetchMock.mockRejectedValueOnce(new DOMException("timed out", "TimeoutError"));
      expect(await deliverInvitationEmail(email())).toEqual({ sent: false, reason: "unavailable" });
    });

    it("without the key nothing is attempted and nothing is claimed", async () => {
      vi.stubEnv("RESEND_API_KEY", "");
      expect(invitationEmailReady()).toBe(false);
      expect(await deliverInvitationEmail(email())).toEqual({ sent: false, reason: "not_configured" });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("never writes the link, the token or the key to the log", async () => {
      fetchMock.mockResolvedValueOnce(reply(500, { message: "boom" }));
      await deliverInvitationEmail(email());
      fetchMock.mockRejectedValueOnce(new Error(`could not reach ${TOKEN}`));
      await deliverInvitationEmail(email());
      const output = logged.mock.calls.flat().join(" ");
      expect(output).not.toBe("");
      expect(output).not.toContain(TOKEN);
      expect(output).not.toContain(KEY);
    });
  });

  describe("invalid recipients", () => {
    it.each(["not-an-email", "", "a@example.com, b@example.com", "a@example.com\nBcc: b@example.com", "Dana <dana@example.com>"])(
      "%j is refused before anything is sent",
      async (to) => {
        expect(await deliverInvitationEmail(email({ to }))).toEqual({ sent: false, reason: "invalid_recipient" });
        expect(fetchMock).not.toHaveBeenCalled();
      },
    );

    it("an address the email service turns down is reported as such", async () => {
      fetchMock.mockResolvedValue(reply(422, { name: "validation_error", message: "Invalid `to` field. The email address needs to follow the `email@example.com` format." }));
      expect(await deliverInvitationEmail(email())).toEqual({ sent: false, reason: "invalid_recipient" });
    });
  });
});

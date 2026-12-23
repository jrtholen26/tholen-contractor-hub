import "@testing-library/jest-dom/vitest";

// Database tests run in the node environment, where there is no window to patch.
if (typeof window !== "undefined") {
  Object.defineProperty(window, "scrollTo", {
    writable: true,
    value: () => {},
  });

  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {},
    }),
  });
}

// No automated test may send a real email: the real key is dropped, and any request that
// still reaches the email service fails. Tests that cover email replace fetch themselves.
delete process.env["RESEND_API_KEY"];
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const target = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (target.includes("api.resend.com")) return Promise.reject(new Error("Tests must not call the email service."));
  return realFetch(input, init);
};

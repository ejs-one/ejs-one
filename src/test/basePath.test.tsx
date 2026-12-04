import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { routerBasename, appHomePath, sharedLoginHref } from "@/lib/basePath";

// Stands in for the real route table: an index route, nested ones, and the
// catch-all, so an unmatched path shows up as EMPTY rather than passing quietly.
const App = () => (
  <Routes>
    <Route path="/" element={<div>INDEX</div>} />
    <Route path="/auth" element={<div>AUTH</div>} />
    <Route path="/admin" element={<div>ADMIN</div>} />
    <Route path="/admin/users" element={<div>ADMINUSERS</div>} />
    <Route path="/reset-password" element={<div>RESET</div>} />
    <Route path="*" element={<div>NOTFOUND</div>} />
  </Routes>
);

// The browser URL the app booted at, and the page it is asked to render.
function renderAt(path: string, baseUrl: string | undefined) {
  return renderToString(
    <MemoryRouter initialEntries={[path]} basename={routerBasename(baseUrl, path)}>
      <App />
    </MemoryRouter>,
  );
}

describe("routerBasename", () => {
  it("normalises Vite's trailing-slash BASE_URL", () => {
    expect(routerBasename("/register/", "/register")).toBe("/register");
    expect(routerBasename("/register", "/register")).toBe("/register");
    expect(routerBasename("/", "/")).toBeUndefined();
    expect(routerBasename("", "/")).toBeUndefined();
    expect(routerBasename(undefined, "/")).toBeUndefined();
  });

  it("falls back to root mode when the path is outside the base", () => {
    // Same build, reached at the root of its own domain.
    expect(routerBasename("/register/", "/")).toBeUndefined();
    expect(routerBasename("/register/", "/admin")).toBeUndefined();
    expect(routerBasename("/register/", "/admin/users")).toBeUndefined();
    // A path that merely starts with the same letters is not inside the base.
    expect(routerBasename("/register/", "/registerx")).toBeUndefined();
  });

  // Regression: with basename "/register/" the URL "/register" matched no route at
  // all and the deployed app rendered a blank page at the link we hand staff.
  it.each([
    ["/register", "INDEX"],
    ["/register/", "INDEX"],
    ["/register/auth", "AUTH"],
    ["/register/admin", "ADMIN"],
    ["/register/admin/users", "ADMINUSERS"],
    ["/register/reset-password", "RESET"],
  ])("under the shared origin: %s renders %s", (path, expected) => {
    expect(renderAt(path, "/register/")).toContain(expected);
  });

  // Regression: the same build is also served at the root of its own domain, where
  // the base does not apply. Hard-coding it there made every page blank.
  it.each([
    ["/", "INDEX"],
    ["/auth", "AUTH"],
    ["/admin", "ADMIN"],
    ["/admin/users", "ADMINUSERS"],
    ["/reset-password", "RESET"],
  ])("standalone at the root: %s renders %s", (path, expected) => {
    expect(renderAt(path, "/register/")).toContain(expected);
  });

  it.each([
    ["/nope", "NOTFOUND"],
    ["/register/nope", "NOTFOUND"],
  ])("unknown paths still show the 404: %s renders %s", (path, expected) => {
    expect(renderAt(path, "/register/")).toContain(expected);
  });
});

describe("appHomePath", () => {
  it("points at the sub-path when inside it, and at the root otherwise", () => {
    expect(appHomePath("/register/", "/register")).toBe("/register/");
    expect(appHomePath("/register/", "/register/admin/users")).toBe("/register/");
    expect(appHomePath("/register/", "/")).toBe("/");
    expect(appHomePath("/register/", "/admin")).toBe("/");
    expect(appHomePath("/", "/")).toBe("/");
    expect(appHomePath(undefined, "/")).toBe("/");
  });
});

describe("sharedLoginHref", () => {
  // One sign-in page: on the shared origin this app's /auth hands off to Sunnydale
  // One's login, carrying the page they were trying to reach.
  it("hands off to the portal login, keeping the intended destination", () => {
    expect(sharedLoginHref("/register/", "/register/auth")).toBe(
      "/login?next=%2Fregister%2Fauth",
    );
    expect(sharedLoginHref("/register/", "/register/auth", "?mode=signup")).toBe(
      "/login?next=%2Fregister%2Fauth%3Fmode%3Dsignup",
    );
  });

  it("keeps the form where the parent portal does not exist", () => {
    // Standalone domain: there is no /login there, so redirecting would strand them.
    expect(sharedLoginHref("/register/", "/auth")).toBeNull();
    expect(sharedLoginHref("/", "/auth")).toBeNull();
  });

  it("carries the page a signed-out visitor was trying to reach", () => {
    // A deep link has to survive the trip through sign-in, so it travels as `next`.
    expect(sharedLoginHref("/register/", "/register/admin/users")).toBe(
      "/login?next=%2Fregister%2Fadmin%2Fusers",
    );
    expect(sharedLoginHref("/register/", "/register/admin", "?tab=users")).toBe(
      "/login?next=%2Fregister%2Fadmin%3Ftab%3Dusers",
    );
  });
});

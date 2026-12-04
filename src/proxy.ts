import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const isProtected =
    request.nextUrl.pathname === "/profile" ||
    request.nextUrl.pathname === "/files";

  if (!isProtected) return NextResponse.next();

  const hasSession = request.cookies
    .getAll()
    .some((cookie) =>
      cookie.name.includes("session_token") && Boolean(cookie.value),
    );

  if (!hasSession) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/profile", "/files"],
};

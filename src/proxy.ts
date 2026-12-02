import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Barreira rápida: sem cookie de sessão vai para /login. A validação real fica em `requireUser`.
 * Ficam de fora: as rotas com autenticação própria — login (`api/auth`), cron (`api/cron`, segredo) e API externa
 * (`api/v1/`, token) — e a documentação pública da API (`/docs`, sem dados: só instruções de uso).
 * `api/v1/` e `docs(?:/|$)` levam o limite do segmento de propósito: não podem liberar `/api/v10` nem `/documents`.
 */
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    if (request.nextUrl.pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|api/auth|api/cron|api/v1/|docs(?:/|$)|_next/static|_next/image|favicon.ico).*)"],
};

import type { Auth } from "@/lib/auth";

/** Cria um usuário da equipe (o cadastro público está desabilitado). */
export async function createUser(auth: Auth, input: { email: string; password: string; name: string }) {
  const ctx = await auth.$context;
  const hash = await ctx.password.hash(input.password);
  const user = await ctx.internalAdapter.createUser(
    {
      email: input.email.toLowerCase(),
      name: input.name,
      emailVerified: true,
    },
    { method: "admin" },
  );
  await ctx.internalAdapter.linkAccount({
    userId: user.id,
    providerId: "credential",
    accountId: user.id,
    password: hash,
  });
  return user;
}

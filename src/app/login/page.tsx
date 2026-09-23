export default async function Login({ searchParams }: PageProps<"/login">) {
  const { error, next } = await searchParams;

  return (
    <main className="flex flex-1 items-center justify-center px-4">
      <form action="/api/login" method="post" className="flex w-full max-w-xs flex-col gap-3">
        <h1 className="text-xl font-semibold">Sign in</h1>
        <input type="hidden" name="next" value={typeof next === "string" ? next : "/"} />
        <input
          type="password"
          name="password"
          placeholder="Password"
          autoComplete="current-password"
          autoFocus
          required
          className="input"
        />
        {error && <p className="text-sm text-red-600">Wrong password.</p>}
        <button className="btn btn-primary">Sign in</button>
      </form>
    </main>
  );
}

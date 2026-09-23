import { PenToolIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default async function Login({ searchParams }: PageProps<"/login">) {
  const { error, next } = await searchParams;

  return (
    <main className="flex flex-1 items-center justify-center px-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <PenToolIcon className="mb-2 size-6" />
          <CardTitle>My Excalidraw</CardTitle>
          <CardDescription>Sign in to edit your drawings.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action="/api/login" method="post" className="flex flex-col gap-4">
            <input type="hidden" name="next" value={typeof next === "string" ? next : "/"} />
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                name="password"
                autoComplete="current-password"
                autoFocus
                required
                aria-invalid={error ? true : undefined}
              />
              {error && <p className="text-sm text-destructive">Wrong password.</p>}
            </div>
            <Button type="submit">Sign in</Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}

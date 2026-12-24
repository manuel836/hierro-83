import { NextResponse } from 'next/server';
import { invalidInput, withUser } from '../../../lib/programs/http';
import { createProgram, listPrograms } from '../../../lib/programs/store';
import { programCreateSchema } from '../../../lib/validation/program';

/** GET /api/programs — programa activo, catálogo y anteriores. */
export async function GET() {
  return withUser(async (client, userId) =>
    NextResponse.json(await listPrograms(client, userId)),
  );
}

/** POST /api/programs — empezar un programa. 409 si ya hay uno activo. */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = programCreateSchema.safeParse(body);
  if (!parsed.success) return invalidInput();
  return withUser(async (client, userId) => {
    const program = await createProgram(client, userId, parsed.data);
    return NextResponse.json({ program }, { status: 201 });
  });
}

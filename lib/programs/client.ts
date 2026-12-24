/** Llamadas del navegador compartidas por las pantallas de programas. */

/** Empieza el día; devuelve la sesión nueva o la que ya estaba en curso. */
export async function requestDayStart(
  programId: string,
  dayId: string,
): Promise<{ sessionId: string; alreadyOpen: boolean }> {
  const res = await fetch(`/api/programs/${programId}/days/${dayId}/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId: crypto.randomUUID() }),
  });
  const body = (await res.json().catch(() => ({}))) as { sessionId?: string };
  if (body.sessionId && (res.ok || res.status === 409)) {
    return { sessionId: body.sessionId, alreadyOpen: !res.ok };
  }
  throw new Error('program_day_start_failed');
}

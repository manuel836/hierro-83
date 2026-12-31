import { NextResponse } from 'next/server';
import { barcodeSchema } from '../../../../../lib/validation/food';
import { lookupBarcode } from '../../../../../lib/foods/openfoodfacts';
import { findOwnByBarcode } from '../../../../../lib/foods/store';
import { takeRequest } from '../../../../../lib/limits/store';
import { invalidInput, withUser } from '../../../../../lib/nutrition/route';

/**
 * GET /api/foods/barcode/[code] — alimento propio con ese código
 * ({ food }) o propuesta de Open Food Facts ({ proposal }), sin guardar.
 */
export async function GET(_request: Request, props: { params: Promise<{ code: string }> }) {
  const params = await props.params;
  const code = barcodeSchema.safeParse(params.code);
  if (!code.success) return invalidInput();
  return withUser(async (client, userId) => {
    const food = await findOwnByBarcode(client, userId, code.data);
    if (food) return NextResponse.json({ food });
    await takeRequest(client, 'barcode');
    const result = await lookupBarcode(code.data);
    switch (result.kind) {
      case 'found':
        return NextResponse.json({ proposal: result.proposal });
      case 'incomplete':
        return NextResponse.json(
          { error: 'incomplete', proposal: result.proposal },
          { status: 422 },
        );
      case 'not_found':
        return NextResponse.json({ error: 'product_not_found' }, { status: 404 });
      default:
        return NextResponse.json({ error: 'lookup_failed' }, { status: 502 });
    }
  });
}

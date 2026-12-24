/** Error con respuesta HTTP: la ruta devuelve { error: code }. */
export class NutritionError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
    this.name = 'NutritionError';
  }
}

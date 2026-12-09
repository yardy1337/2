/** Ошибка предметной области: code — для программ, message — человеческим языком для покупателя. */
export class AppError extends Error {
  constructor(public code: string, message: string, public status = 422, public details?: unknown) {
    super(message);
  }
}

export const notFound = (what = "Страница") => new AppError("NOT_FOUND", `${what} не найден(а)`, 404);

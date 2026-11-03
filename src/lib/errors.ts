export function describeError(error: unknown): string {
  if (error instanceof Error) {
    const cause =
      'cause' in error && error.cause != null ? ` · ${describeError(error.cause)}` : '';
    const message = error.message?.trim() || 'пустое сообщение';
    return `${error.name}: ${message}${cause}`;
  }
  if (typeof error === 'string') return error || 'пустая строка';
  if (error && typeof error === 'object') {
    try {
      const text = JSON.stringify(error);
      return text && text !== '{}' ? text : 'пустой объект ошибки';
    } catch {
      return String(error);
    }
  }
  return String(error);
}

// frontend/src/screens/auth/submitGuard.ts
// Çift gönderim kilidi: aynı anda gelen ikinci çağrı (6. rakamda otomatik gönderim, iOS kod
// önerisinin çift tetiklemesi, butona basma) yeni istek başlatmaz. Başarıdan sonra da kapalı kalır.
// React state'inden bağımsız, senkron çalışır.
export type SubmitGuard = {
  readonly busy: boolean;
  readonly done: boolean;
  run<T>(fn: () => Promise<T>, isSuccess: (result: T) => boolean): Promise<T | undefined>;
};

export function createSubmitGuard(): SubmitGuard {
  let inFlight = false;
  let succeeded = false;
  return {
    get busy() {
      return inFlight;
    },
    get done() {
      return succeeded;
    },
    async run(fn, isSuccess) {
      if (inFlight || succeeded) return undefined;
      inFlight = true;
      try {
        const result = await fn();
        if (isSuccess(result)) succeeded = true;
        return result;
      } finally {
        inFlight = false;
      }
    },
  };
}

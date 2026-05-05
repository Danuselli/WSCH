// Workaround: Electron stellt seine APIs nicht via npm bereit
// Dies ist ein Mock-Modul für TypeScript
declare global {
  namespace NodeJS {
    interface Global {
      electron: any;
    }
  }
}

export {};

declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    DB_GATEWAY_URL?: string;
    DB_GATEWAY_SECRET?: string;
    // Shared secret of the sign-in program: it alone may report sign-ins and sign-outs of any login to /api/activity.
    PAYROLL_INTERNAL_KEY?: string;
    // '1' in the single-process hosting edition (deploy/hostinger/main.mjs): there is no Biometric Attendance app next to the server: the machine screens work from the punches the office computer pushes (lib/machine-store.ts), and addresses that people type in are never called.
    PAYROLL_HOSTED?: string;
  PAYROLL_CONFIRM_PASSWORD?: string;
    // '1' in an installation of another company that shares the dataset keys of the first one (Rachi): the employee lists of the first company's sample salary sheets are not used.
    PAYROLL_NO_MEMBERSHIP?: string;
  }
}

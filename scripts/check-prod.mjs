import { auditProdConfig } from '../server/api/prod-check.mjs';

const args = new Set(process.argv.slice(2));
if (args.has('--help') || args.has('-h')) {
  console.log(`Usage: node scripts/check-prod.mjs [--strict] [--json]

Checks Railway / production environment variables without printing secrets.
  --strict  Exit with code 1 if any beta-critical check is warn or fail
  --json    Print machine-readable JSON output
`);
  process.exit(0);
}

const strict = args.has('--strict');
const report = auditProdConfig(process.env);

if (args.has('--json')) {
  console.log(JSON.stringify(report, null, 2));
} else {
  const badge = { ok: '[OK]   ', warn: '[UYARI]', fail: '[HATA] ' };
  console.log('Alınır mı? Canlı Ortam Kontrolü\n');
  for (const check of report.checks) {
    const tag = check.requiredForBeta ? ' (beta kritik)' : '';
    console.log(`${badge[check.status]} ${check.label}${tag}`);
    console.log(`        ${check.detail}`);
  }
  console.log(
    `\nÖzet: ${report.summary.ok} hazır · ${report.summary.warn} uyarı · ${report.summary.fail} hata` +
      ` | Açık beta hazır mı: ${report.readyForBeta ? 'EVET' : 'HAYIR'}`,
  );
}

if (report.summary.fail > 0 || (strict && !report.readyForBeta)) {
  process.exitCode = 1;
}

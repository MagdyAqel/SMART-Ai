// استهلاك حصة Firestore الفعلي لكل ساعة (من Cloud Monitoring): قراءات وكتابات مجمّعة بلا أي بيانات متدربين.
// القراءة من Monitoring لا تستهلك حصة قاعدة البيانات. التشغيل: node functions/scripts/usage-report.js --project ID [--hours 48]
import { GoogleAuth } from "google-auth-library";

const arg = (k, d) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const project = arg("--project");
const hours = Number(arg("--hours", 48));
const client = await new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/monitoring.read"] }).getClient();
const end = new Date();
const start = new Date(end - hours * 3600_000);

async function series(metric, group) {
  const p = new URLSearchParams({
    filter: `metric.type="firestore.googleapis.com/${metric}"`,
    "interval.startTime": start.toISOString(), "interval.endTime": end.toISOString(),
    "aggregation.alignmentPeriod": "3600s", "aggregation.perSeriesAligner": "ALIGN_SUM", "aggregation.crossSeriesReducer": "REDUCE_SUM",
  });
  p.append("aggregation.groupByFields", `metric.labels.${group}`);
  const { data } = await client.request({ url: `https://monitoring.googleapis.com/v3/projects/${project}/timeSeries?${p}` });
  return data.timeSeries || [];
}
for (const [metric, group] of [["document/read_count", "type"], ["document/write_count", "op"], ["document/delete_count", "x"], ["api/request_count", "api_method"]]) {
  try {
    const rows = {};
    const cols = new Set();
    for (const s of await series(metric, group)) {
      const name = s.metric?.labels?.[group] || "all";
      cols.add(name);
      for (const pt of s.points) (rows[pt.interval.endTime.slice(5, 13)] ||= {})[name] = Number(pt.value.int64Value ?? pt.value.doubleValue ?? 0);
    }
    console.log(`\n== ${metric} (UTC)`);
    console.log(["hour", ...cols].join("\t"));
    for (const h of Object.keys(rows).sort()) console.log([h, ...[...cols].map((c) => rows[h][c] || 0)].join("\t"));
  } catch (e) {
    console.log(`\n== ${metric}: ${e.response?.status || ""} ${String(e.response?.data?.error?.message || e.message).slice(0, 200)}`);
  }
}

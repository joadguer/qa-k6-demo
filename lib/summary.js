// Builds handleSummary(): a Markdown table of every threshold, plus the raw metrics as JSON.
const format = (value) => (Number.isInteger(value) ? String(value) : value.toFixed(3));

export function summaryFor(testName) {
  return (data) => {
    const rows = [];
    for (const [metric, { values, thresholds }] of Object.entries(data.metrics)) {
      for (const [rule, { ok }] of Object.entries(thresholds || {})) {
        const stat = rule.split(/[<>=!]/)[0].trim();
        const actual = values[stat] === undefined ? 'n/a' : format(values[stat]);
        rows.push(`| ${ok ? '✅' : '❌'} | \`${metric}\` | \`${rule}\` | ${actual} |`);
      }
    }
    const { count, rate } = data.metrics.http_reqs.values;
    const markdown = [
      `### k6 ${testName} test`,
      '',
      `${count} requests, ${rate.toFixed(1)} per second on average`,
      '',
      '| | Metric | Threshold | Actual |',
      '|---|---|---|---:|',
      ...rows.sort(),
      '',
    ].join('\n');

    const file = `results/${__ENV.RESULT_NAME || testName}`;
    return {
      stdout: `\n${markdown}\n`,
      [`${file}.md`]: markdown,
      [`${file}.json`]: JSON.stringify(data, null, 2),
    };
  };
}

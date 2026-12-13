export function formatArrival(value) {
  return value == null ? '—' : value.toFixed(1);
}

export function buildPanel(blind, flood) {
  const summary = blind.summary.p_filter;
  const max = Math.max(...blind.results.map(row => row.p_filter));
  const copy = `Highest forecast in ${blind.results.length} monthly runs: ${Number((max * 100).toFixed(2))}%. The lake failed on 3 October 2023. ${summary.hits} of ${summary.hit_windows} failure windows flagged, ${summary.false_alarms} false alarms in ${summary.nonevent_windows}.`;
  const paragraph = document.querySelector('#forecast-summary');
  paragraph.replaceChildren(...copy.split(/(\d+(?:\.\d+)?%?)/).map((part, i) => {
    if (i % 2 === 0) return document.createTextNode(part);
    const span = document.createElement('span'); span.className = 'number'; span.textContent = part; return span;
  }));
  const stations = document.querySelector('#stations');
  stations.replaceChildren();
  for (const km of [10, 20, 30, 40, 50, 60, 70]) {
    const row = document.createElement('tr');
    for (const value of [km, formatArrival(flood.stations.arrival_min[km]), Math.round(flood.stations.peak_Q_m3s[km]).toLocaleString('en')]) {
      const cell = document.createElement('td'); cell.textContent = value; row.append(cell);
    }
    stations.append(row);
  }
}

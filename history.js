// Points at a day of the history chart, or a week on phones, and says how many commits it had.
// scripts/update-history.mjs draws the chart; without this script it stands as it is.
(() => {
  const figure = document.querySelector('.history');
  const plot = figure.querySelector('.history-plot');
  const counts = figure.dataset.commits.split(',').map(Number);
  const weekly = matchMedia('(max-width: 900px)');
  const cursor = document.createElement('span');
  cursor.className = 'history-cursor';
  const readout = document.createElement('span');
  readout.className = 'history-readout';
  plot.parentElement.append(cursor, readout); // last, over the month labels

  const name = (day, year) => new Date(Date.parse(figure.dataset.start) + day * 86400000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year, timeZone: 'UTC' });
  function point(event) {
    const box = plot.getBoundingClientRect();
    const day = Math.min(counts.length - 1, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * counts.length)));
    const to = weekly.matches ? counts.length - Math.floor((counts.length - 1 - day) / 7) * 7 : day + 1;
    const from = weekly.matches ? Math.max(0, to - 7) : day;
    const commits = counts.slice(from, to).reduce((sum, count) => sum + count, 0);
    readout.textContent = `${to - from > 1 ? `${name(from)} – ` : ''}${name(to - 1, 'numeric')} · ${commits} commit${commits === 1 ? '' : 's'}`;
    cursor.style.left = `${(from / counts.length) * 100}%`;
    cursor.style.width = `${((to - from) / counts.length) * 100}%`;
    figure.classList.add('is-pointed');
    const half = readout.offsetWidth / 2;
    readout.style.left = `${Math.min(box.width - half, Math.max(half, ((from + to) / 2 / counts.length) * box.width))}px`;
  }
  plot.addEventListener('pointermove', point);
  plot.addEventListener('pointerdown', point);
  // A finger leaves as it lifts, so what it tapped stays until it taps elsewhere.
  plot.addEventListener('pointerleave', (event) => { if (event.pointerType !== 'touch') figure.classList.remove('is-pointed'); });
  document.addEventListener('pointerdown', (event) => { if (!plot.contains(event.target)) figure.classList.remove('is-pointed'); });
})();

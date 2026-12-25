// The bar across the top of the page: how far down the page the reader is.
const bar = document.querySelector("[data-scroll-progress]");
const page = document.documentElement;
let waiting = false;

function update() {
  waiting = false;
  const distance = page.scrollHeight - page.clientHeight;
  const share = distance > 0 ? Math.min(1, Math.max(0, window.scrollY / distance)) : 0;
  bar.style.width = `${share * 100}%`;
}

function schedule() {
  if (waiting) return;
  waiting = true;
  requestAnimationFrame(update);
}

addEventListener("scroll", schedule, { passive: true });
addEventListener("resize", schedule);
// The page grows and shrinks when lists open and close.
new ResizeObserver(schedule).observe(document.body);
update();

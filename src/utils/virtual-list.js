export const VIRTUAL_THRESHOLD = 200;

const OVERSCAN = 8;

function findStartIndex(offsets, targetY) {
  let lo = 0;
  let hi = offsets.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (offsets[mid + 1] <= targetY) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function mountVirtualList({ scrollContainer, host, items, renderItem, onClick }) {
  const offsets = new Array(items.length + 1);
  offsets[0] = 0;
  for (let i = 0; i < items.length; i++) {
    offsets[i + 1] = offsets[i] + items[i].height;
  }
  const totalHeight = offsets[items.length];

  host.innerHTML = `<div class="vlist-spacer" style="height:${totalHeight}px"><div class="vlist-window"></div></div>`;
  const winEl = host.querySelector(".vlist-window");

  let lastStart = -1;
  let lastEnd = -1;
  let rafId = null;

  const paint = () => {
    rafId = null;
    if (!host.isConnected) return;

    const hostTop = host.offsetTop;
    const scrollTop = Math.max(0, scrollContainer.scrollTop - hostTop);
    const viewHeight = scrollContainer.clientHeight || 600;

    const rawStart = findStartIndex(offsets, scrollTop);
    const start = Math.max(0, rawStart - OVERSCAN);

    let end = rawStart;
    const limitY = scrollTop + viewHeight;
    while (end < items.length && offsets[end] < limitY) end++;
    end = Math.min(items.length, end + OVERSCAN);

    if (start === lastStart && end === lastEnd) return;
    lastStart = start;
    lastEnd = end;

    winEl.style.transform = `translateY(${offsets[start]}px)`;
    let html = "";
    for (let i = start; i < end; i++) {
      html += renderItem(items[i]);
    }
    winEl.innerHTML = html;
  };

  const schedulePaint = () => {
    if (rafId != null) return;
    rafId = window.requestAnimationFrame(paint);
  };

  const handleClick = (e) => {
    if (onClick) onClick(e);
  };

  host.addEventListener("click", handleClick);
  scrollContainer.addEventListener("scroll", schedulePaint, { passive: true });
  window.addEventListener("resize", schedulePaint, { passive: true });

  paint();

  return () => {
    if (rafId != null) window.cancelAnimationFrame(rafId);
    host.removeEventListener("click", handleClick);
    scrollContainer.removeEventListener("scroll", schedulePaint);
    window.removeEventListener("resize", schedulePaint);
  };
}

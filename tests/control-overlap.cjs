// Browser-side geometry check. Pass a foreground UI selector to page.evaluate.
module.exports = function controlOverlap(selector) {
  const root = document.querySelector(selector);
  if (!root) return ['Missing ' + selector];
  const errors = [], targets = [];
  const label = el => el.id || el.getAttribute('aria-label') || el.textContent.trim().slice(0,32) || el.className;
  for (const el of root.querySelectorAll('button, a[href], [role="button"], input:not([type=hidden]), select')) {
    if (!el.checkVisibility({checkOpacity:true, checkVisibilityCSS:true}) || el.closest('[inert]')) continue;
    const rect = el.getBoundingClientRect();
    let left=Math.max(0,rect.left), top=Math.max(0,rect.top);
    let right=Math.min(innerWidth,rect.right), bottom=Math.min(innerHeight,rect.bottom);
    for (let parent=el.parentElement; parent; parent=parent.parentElement) {
      const style=getComputedStyle(parent), box=parent.getBoundingClientRect();
      if (style.overflowX!=='visible') { left=Math.max(left,box.left); right=Math.min(right,box.right); }
      if (style.overflowY!=='visible') { top=Math.max(top,box.top); bottom=Math.min(bottom,box.bottom); }
    }
    if (right-left<=2 || bottom-top<=2) continue;
    for (const prev of targets) {
      if (prev.el.contains(el) || el.contains(prev.el)) continue;
      if (Math.min(prev.right,right)-Math.max(prev.left,left)>2 &&
          Math.min(prev.bottom,bottom)-Math.max(prev.top,top)>2)
        errors.push('Overlap: '+label(prev.el)+' / '+label(el));
    }
    targets.push({el,left,right,top,bottom});
    const x=rect.left+rect.width/2, y=rect.top+rect.height/2;
    if (!el.matches(':disabled') && getComputedStyle(el).pointerEvents!=='none' && x>left && x<right && y>top && y<bottom) {
      const hit=document.elementFromPoint(x,y);
      if (!el.contains(hit)) errors.push('Covered: '+label(el)+' by '+(hit && label(hit)));
    }
  }
  return errors;
};

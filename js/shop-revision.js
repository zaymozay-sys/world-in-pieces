// Keep search and the result count visible when browsing on small screens.
const ShopRevision = (() => {
  const expanded = new Set();
  function fold(key, nodes) {
    if (!nodes.length || key !== 'stash' && !matchMedia('(max-width: 760px), (max-height: 480px)').matches) return;
    const group = document.createElement('details'), label = document.createElement('summary');
    group.className = 'catalog-options';
    label.textContent = I18N.lang === 'en' ? 'Filters and sorting' : 'Фильтры и сортировка';
    group.open = expanded.has(key);
    group.ontoggle = () => group.open ? expanded.add(key) : expanded.delete(key);
    nodes[0].before(group);
    group.append(label, ...nodes);
  }
  function enhance(modal) {
    const start = modal.querySelector('.shop-gear .shop-view-controls');
    if (!start) return;
    const nodes = [];
    for (let n = start; n && !n.matches('.shop-count,.card-list'); n = n.nextElementSibling) nodes.push(n);
    fold('shop', nodes);
  }
  return {enhance, fold};
})();

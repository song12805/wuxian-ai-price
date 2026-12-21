(function () {
  // 1. Theme toggle
  const root = document.documentElement;
  const saved = localStorage.getItem("wx_theme");
  if (saved === "dark" || (!saved && window.matchMedia("(prefers-color-scheme: dark)").matches)) {
    root.setAttribute("data-theme", "dark");
  }
  const themeBtn = document.getElementById("theme-toggle");
  if (themeBtn) {
    const syncIcon = () => {
      themeBtn.textContent = root.getAttribute("data-theme") === "dark" ? "☀️ 亮色" : "🌙 暗色";
    };
    syncIcon();
    themeBtn.addEventListener("click", () => {
      const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      localStorage.setItem("wx_theme", next);
      syncIcon();
    });
  }

  // 2. Search Modal (Cmd+K / Ctrl+K)
  const modal = document.getElementById("search-modal");
  const openBtn = document.getElementById("search-open");
  const input = document.getElementById("search-input");
  const resultsEl = document.getElementById("search-results");
  let searchData = null;

  async function ensureSearchData() {
    if (searchData) return searchData;
    try {
      const r = await fetch("/search-index.json");
      searchData = await r.json();
    } catch {
      searchData = [];
    }
    return searchData;
  }

  function renderSearch(q) {
    if (!resultsEl || !searchData) return;
    const kw = (q || "").trim().toLowerCase();
    const list = kw
      ? searchData.filter((x) => (x.name + " " + x.sub + " " + x.type).toLowerCase().includes(kw)).slice(0, 12)
      : searchData.slice(0, 10);
    if (list.length === 0) {
      resultsEl.innerHTML = '<div style="padding:18px;text-align:center;color:var(--text-faint);font-size:13px;">没有找到匹配的商品或店铺</div>';
      return;
    }
    resultsEl.innerHTML = list
      .map(
        (x) =>
          `<a class="search-item" href="${x.url}">
            <div>
              <div style="font-weight:600">${x.name}</div>
              <div style="font-size:12px;color:var(--text-faint)">${x.sub}</div>
            </div>
            <span class="badge ${x.type === "SKU" ? "badge-blue" : "badge-gray"}">${x.price || x.type}</span>
          </a>`
      )
      .join("");
  }

  async function openSearch() {
    if (!modal) return;
    modal.classList.add("open");
    await ensureSearchData();
    renderSearch(input ? input.value : "");
    if (input) input.focus();
  }
  function closeSearch() {
    if (modal) modal.classList.remove("open");
  }

  if (openBtn) openBtn.addEventListener("click", openSearch);
  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeSearch();
    });
  }
  if (input) {
    input.addEventListener("input", () => renderSearch(input.value));
  }
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openSearch();
    } else if (e.key === "Escape") {
      closeSearch();
    }
  });

  // 3. SKU Detail Page Client-Side Filter
  const offerTable = document.getElementById("offer-table-body");
  if (offerTable) {
    const rows = Array.from(offerTable.querySelectorAll("tr"));
    const stockCheck = document.getElementById("filter-instock");
    const kwInput = document.getElementById("filter-kw");
    const tagPills = Array.from(document.querySelectorAll("[data-tag-filter]"));
    const countLabel = document.getElementById("offer-visible-count");
    let activeTag = "ALL";

    function applyFilter() {
      const onlyStock = stockCheck ? stockCheck.checked : false;
      const kw = (kwInput ? kwInput.value : "").trim().toLowerCase();
      let shown = 0;
      for (const tr of rows) {
        const inStock = tr.dataset.instock === "1";
        const tags = (tr.dataset.tags || "").split("|");
        const text = (tr.dataset.text || "").toLowerCase();
        const okStock = !onlyStock || inStock;
        const okTag = activeTag === "ALL" || tags.includes(activeTag);
        const okKw = !kw || text.includes(kw);
        const visible = okStock && okTag && okKw;
        tr.style.display = visible ? "" : "none";
        if (visible) shown++;
      }
      if (countLabel) countLabel.textContent = String(shown);
    }

    if (stockCheck) stockCheck.addEventListener("change", applyFilter);
    if (kwInput) kwInput.addEventListener("input", applyFilter);
    for (const pill of tagPills) {
      pill.addEventListener("click", () => {
        tagPills.forEach((p) => p.classList.remove("active"));
        pill.classList.add("active");
        activeTag = pill.dataset.tagFilter;
        applyFilter();
      });
    }
    applyFilter();
  }
})();

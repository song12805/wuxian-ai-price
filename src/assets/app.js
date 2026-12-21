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
      themeBtn.textContent = root.getAttribute("data-theme") === "dark" ? "☀" : "☾";
    };
    syncIcon();
    themeBtn.addEventListener("click", () => {
      const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      localStorage.setItem("wx_theme", next);
      syncIcon();
    });
  }

  // 2. Global Cmd+K Search Modal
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
    if (!list.length) {
      resultsEl.innerHTML = '<div style="padding:18px;text-align:center;color:var(--text-faint);font-size:13px;">未找到匹配的商品或店铺</div>';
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
            <span class="tag ${x.type === "SKU" ? "good" : ""}">${x.price || x.type}</span>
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
  if (openBtn) openBtn.addEventListener("click", openSearch);
  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) modal.classList.remove("open");
    });
  }
  if (input) input.addEventListener("input", () => renderSearch(input.value));
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openSearch();
    } else if (e.key === "Escape" && modal) {
      modal.classList.remove("open");
    }
  });

  // 3. Homepage Interactive Category Tabs + Sort + Filter
  const skuGrid = document.getElementById("home-sku-grid");
  if (skuGrid) {
    const cards = Array.from(skuGrid.querySelectorAll(".sku-card"));
    const tabs = Array.from(document.querySelectorAll("[data-cat-tab]"));
    const sortSel = document.getElementById("home-sort");
    const homeKw = document.getElementById("home-kw");
    let activeCat = "all";

    function updateGrid() {
      const kw = (homeKw ? homeKw.value : "").trim().toLowerCase();
      const sortBy = sortSel ? sortSel.value : "default";

      const visible = cards.filter((c) => {
        const okCat = activeCat === "all" || c.dataset.cat === activeCat;
        const okKw = !kw || (c.dataset.search || "").toLowerCase().includes(kw);
        c.style.display = okCat && okKw ? "" : "none";
        return okCat && okKw;
      });

      if (sortBy !== "default") {
        visible.sort((a, b) => {
          if (sortBy === "price-asc") return Number(a.dataset.price) - Number(b.dataset.price);
          if (sortBy === "save-desc") return Number(b.dataset.save) - Number(a.dataset.save);
          if (sortBy === "shops-desc") return Number(b.dataset.shops) - Number(a.dataset.shops);
          return 0;
        });
        for (const c of visible) skuGrid.appendChild(c);
      }
    }

    for (const tab of tabs) {
      tab.addEventListener("click", () => {
        tabs.forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        activeCat = tab.dataset.catTab;
        updateGrid();
      });
    }
    if (sortSel) sortSel.addEventListener("change", updateGrid);
    if (homeKw) homeKw.addEventListener("input", updateGrid);
  }

  // 4. SKU Detail Offer Filter
  const offerBody = document.getElementById("offer-table-body");
  if (offerBody) {
    const rows = Array.from(offerBody.querySelectorAll("tr"));
    const stockCheck = document.getElementById("filter-instock");
    const kwInput = document.getElementById("filter-kw");
    const chips = Array.from(document.querySelectorAll("[data-tag-filter]"));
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
        const visible = (!onlyStock || inStock) && (activeTag === "ALL" || tags.includes(activeTag)) && (!kw || text.includes(kw));
        tr.style.display = visible ? "" : "none";
        if (visible) shown++;
      }
      if (countLabel) countLabel.textContent = String(shown);
    }

    if (stockCheck) stockCheck.addEventListener("change", applyFilter);
    if (kwInput) kwInput.addEventListener("input", applyFilter);
    for (const chip of chips) {
      chip.addEventListener("click", () => {
        chips.forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        activeTag = chip.dataset.tagFilter;
        applyFilter();
      });
    }
    applyFilter();
  }
})();

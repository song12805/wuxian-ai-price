(() => {
  const $ = selector => document.querySelector(selector);
  const root = document.documentElement;
  const theme = $("#theme-toggle");
  const syncTheme = () => theme.setAttribute("aria-pressed", root.dataset.theme === "dark");
  syncTheme();
  theme.addEventListener("click", () => {
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    syncTheme();
    try { localStorage.setItem("wx_theme", next); } catch { /* Storage may be disabled. */ }
  });

  // Match multiple terms even if there are extra words between them.
  function matches(text, query) {
    const haystack = text.toLowerCase();
    return query.toLowerCase().trim().split(/\s+/).every(term => haystack.includes(term));
  }

  const modal = $("#search-modal");
  const input = $("#search-input");
  const results = $("#search-results");
  let index;
  function renderSearch() {
    if (!index) return;
    const items = index.filter(x => matches([x.name, x.sub, x.type].join(" "), input.value)).slice(0, 12);
    results.replaceChildren();
    if (!items.length) results.textContent = "未找到匹配的商品、店铺或攻略";
    for (const item of items) {
      const link = document.createElement("a");
      link.href = item.url;
      if (item.sponsored) link.rel = "sponsored nofollow noopener noreferrer";
      link.innerHTML = '<div><strong></strong><small></small></div><span class="tag good"></span>';
      link.querySelector("strong").textContent = item.name;
      link.querySelector("small").textContent = item.sub;
      link.querySelector(".tag").textContent = item.price || item.type;
      results.append(link);
    }
    results.scrollTop = 0;
  }

  async function openSearch() {
    if (modal.open) return input.select();
    modal.showModal();
    input.select();
    if (!index) {
      results.textContent = "正在加载搜索索引…";
      try {
        const response = await fetch("/search-index.json");
        if (!response.ok) throw new Error();
        index = await response.json();
      } catch {
        results.textContent = "加载失败，请关闭后重新打开搜索";
        return;
      }
    }
    renderSearch();
  }

  $("#search-open").addEventListener("click", openSearch);
  modal.addEventListener("click", e => {
    if (e.target === modal || e.target.closest("button")) modal.close();
  });
  input.addEventListener("input", renderSearch);
  document.addEventListener("keydown", e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openSearch();
    } else if (modal.open && !e.isComposing) {
      if (e.key === "Escape") {
        e.preventDefault();
        modal.close();
        return;
      }
      const links = [...results.querySelectorAll("a")];
      if (e.key === "Enter" && e.target === input) links[0]?.click();
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const i = links.indexOf(e.target) + (e.key === "ArrowDown" ? 1 : -1);
        (links[i] || input).focus();
      }
    }
  });

  function bindFilters(selector, onChange) {
    const buttons = [...document.querySelectorAll(selector)];
    for (const button of buttons) {
      button.addEventListener("click", () => {
        for (const b of buttons) b.setAttribute("aria-pressed", b === button);
        onChange(button);
      });
    }
  }

  function initPage() {
    for (const current of document.querySelectorAll('[aria-current="page"]')) {
      const bar = current.parentElement;
      if (bar && bar.scrollWidth > bar.clientWidth) {
        bar.scrollLeft = current.getBoundingClientRect().left - bar.getBoundingClientRect().left
          + (current.offsetWidth - bar.clientWidth) / 2;
      }
      if (bar?.classList.contains("sibling-bar") && bar.scrollHeight > bar.clientHeight) {
        bar.scrollTop += current.getBoundingClientRect().top - bar.getBoundingClientRect().top
          + (current.offsetHeight - bar.clientHeight) / 2;
      }
    }

    // Preserve the column labels when informational tables stack on narrow screens.
    for (const table of document.querySelectorAll(".table-wrap table")) {
      const headings = [...table.tHead.rows[0].cells].map(th => th.textContent);
      for (const row of table.tBodies[0].rows) {
        for (const cell of row.cells) cell.dataset.label = headings[cell.cellIndex];
      }
    }

    const board = $("#relay-rows");
    if (board) {
      const { rows, models, exchange } = JSON.parse($("#relay-data").textContent);
      const elements = new Map([...board.rows].map(row => [row.dataset.slug, row]));
      const sort = $("#relay-sort");
      const model = $("#model");
      const fields = [...document.querySelectorAll(".calc-fields input")];
      const result = $("#costs");
      let filterKey = "all";
      let visible = rows;

      function estimate() {
        if (fields.some(field => !field.validity.valid)) {
          result.textContent = "请在三项费用与用量中输入 0 至 1 亿之间的数字。";
          return;
        }
        const [inputVal, outputVal, monthly] = fields.map(field => field.valueAsNumber);
        const cost = ([i, o]) => inputVal * i + outputVal * o;
        const official = cost(models[model.value].usd) * exchange;
        const quotes = visible.filter(r => r.models[model.value])
          .map(r => ({ name: r.name, price: cost(r.models[model.value]) }))
          .sort((a, b) => a.price - b.price);
        const best = quotes[0];
        const totals = [
          ["官方 API", official], [best ? "中转站 · " + best.name : "中转站暂无同款", best?.price], ["订阅月卡", monthly],
        ];
        const min = Math.min(...totals.map(([, v]) => v ?? Infinity));
        result.replaceChildren();
        for (const [label, value] of totals) {
          const box = document.createElement("div");
          const amount = document.createElement("strong");
          if (value != null && value.toFixed(2) === min.toFixed(2)) {
            box.className = "cheapest";
            box.append("最低 · ");
          }
          amount.textContent = value == null ? "—" : "¥" + value.toFixed(2);
          box.append(label, amount);
          result.append(box);
        }
      }

      function updateBoard() {
        const compare = {
          score: (a, b) => b.score - a.score,
          multiplier: (a, b) => a.multiplier - b.multiplier,
          claude: (a, b) => (a.models.claude?.[0] ?? Infinity) - (b.models.claude?.[0] ?? Infinity),
        };
        visible = rows.filter(row => filterKey === "all" || row[filterKey]).sort(compare[sort.value]);
        board.replaceChildren(...visible.map(row => elements.get(row.slug)));
        estimate();
      }
      bindFilters("[data-relay]", button => {
        filterKey = button.dataset.relay;
        updateBoard();
      });
      for (const field of fields) field.addEventListener("input", estimate);
      model.addEventListener("change", estimate);
      sort.addEventListener("change", updateBoard);
      updateBoard();
    }

    const market = $("#market-table");
    if (market) {
      const groups = [...market.tBodies];
      const sort = $("#home-sort");
      const query = $("#home-kw");
      let category = "all";
      function filter() {
        const bySpec = groups.some(group => matches(group.dataset.spec, query.value));
        for (const group of groups) {
          const { cat, spec, stores } = group.dataset;
          const search = bySpec ? spec : spec + " " + stores;
          group.hidden = (category !== "all" && cat !== category) || !matches(search, query.value);
        }
        $(".empty").hidden = groups.some(group => !group.hidden);
      }

      function reorder() {
        const order = {
          "price-asc": (a, b) => a.dataset.price - b.dataset.price,
          "save-desc": (a, b) => b.dataset.save - a.dataset.save,
          "shops-desc": (a, b) => b.dataset.shops - a.dataset.shops,
        }[sort.value];
        market.append(...(order ? [...groups].sort(order) : groups));
      }

      market.addEventListener("click", e => {
        const row = e.target.closest(".summary");
        const button = row?.querySelector("button");
        if (!button || e.target.closest("a")) return;
        const panel = document.getElementById(button.getAttribute("aria-controls"));
        const open = button.getAttribute("aria-expanded") !== "true";
        row.parentElement.classList.toggle("expanded", open);
        button.setAttribute("aria-expanded", open);
        button.querySelector("span").textContent = open ? "收起低价" : "展开低价";
        panel.inert = !open;
      });

      bindFilters("[data-cat-tab]", button => {
        category = button.dataset.catTab;
        filter();
      });
      query.addEventListener("input", filter);
      sort.addEventListener("change", reorder);
      $(".empty button").addEventListener("click", () => {
        query.value = "";
        $('[data-cat-tab="all"]')?.click();
        filter();
        query.focus();
      });
      reorder();
      filter();
    }

    const offers = $("#offer-table-body");
    if (offers) {
      const stock = $("#filter-instock");
      const query = $("#filter-kw");
      const buttons = [...document.querySelectorAll("[data-tag-filter]")];
      const more = $("#more-tags");
      const selected = new Set();
      function updateTags() {
        const expanded = more?.getAttribute("aria-expanded") === "true";
        let extra = 0;
        for (const button of buttons) {
          const tag = button.dataset.tagFilter;
          const active = tag === "ALL" ? !selected.size : selected.has(tag);
          button.setAttribute("aria-pressed", active);
          const optional = button.hasAttribute("data-extra") && !active;
          if (optional) extra++;
          button.hidden = optional && !expanded;
        }
        if (more) {
          more.hidden = !extra;
          more.textContent = expanded ? "收起" : `更多 ${extra} 个`;
        }
      }
      more?.addEventListener("click", () => {
        more.setAttribute("aria-expanded", more.getAttribute("aria-expanded") !== "true");
        updateTags();
      });
      function filter() {
        const shops = new Set();
        const required = [...selected];
        for (const row of offers.rows) {
          const { instock, tags, text, shop } = row.dataset;
          const attributes = tags.split("|");
          row.hidden = (stock.checked && instock !== "1") ||
            !required.every(tag => attributes.includes(tag)) || !matches(text, query.value);
          if (!row.hidden) shops.add(shop);
        }
        $("#offer-visible-count").textContent = shops.size;
        $(".empty").hidden = shops.size > 0;
      }
      for (const button of buttons) button.addEventListener("click", () => {
        const tag = button.dataset.tagFilter;
        if (tag === "ALL") selected.clear();
        else if (selected.has(tag)) selected.delete(tag);
        else selected.add(tag);
        updateTags();
        filter();
      });
      updateTags();
      query.addEventListener("input", filter);
      stock.addEventListener("change", filter);
      $(".empty button").addEventListener("click", () => {
        query.value = "";
        stock.checked = false;
        $('[data-tag-filter="ALL"]').click();
        query.focus();
      });
      filter();
    }
  }

  initPage();

  // Instant soft navigation + background prefetch for top nav tabs & internal pages.
  const pageCache = new Map();
  const isSoftLink = a => {
    if (!a || a.target || a.hasAttribute("download")) return false;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return false;
    if (url.pathname.endsWith(".json") || url.pathname.endsWith(".txt") || url.pathname.endsWith(".xml")) return false;
    return true;
  };

  function prefetch(url) {
    const key = new URL(url, location.href).pathname;
    if (pageCache.has(key)) return pageCache.get(key);
    const promise = fetch(key, { headers: { "X-Requested-With": "pjax" } })
      .then(r => (r.ok ? r.text() : Promise.reject()))
      .catch(() => { pageCache.delete(key); return null; });
    pageCache.set(key, promise);
    return promise;
  }

  async function softNavigate(href, push = true) {
    const target = new URL(href, location.href);
    if (target.pathname === location.pathname && target.hash) {
      const el = document.getElementById(target.hash.slice(1));
      if (el) el.scrollIntoView({ behavior: "smooth" });
      return;
    }
    const html = await prefetch(target.pathname);
    if (!html) { location.href = href; return; }
    const doc = new DOMParser().parseFromString(html, "text/html");
    const nextMain = doc.querySelector("main.shell");
    const curMain = $("main.shell");
    if (!nextMain || !curMain) { location.href = href; return; }

    document.title = doc.title;
    curMain.replaceWith(nextMain);

    const nextNav = doc.querySelector("nav.nav-pills");
    const curNav = $("nav.nav-pills");
    if (nextNav && curNav) curNav.replaceWith(nextNav);

    if (push) history.pushState(null, "", target.pathname + target.search + target.hash);
    if (modal.open) modal.close();
    if (target.hash) {
      document.getElementById(target.hash.slice(1))?.scrollIntoView();
    } else {
      window.scrollTo(0, 0);
    }
    initPage();
  }

  document.addEventListener("click", e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = e.target.closest("a");
    if (!isSoftLink(link)) return;
    e.preventDefault();
    softNavigate(link.href, true);
  });

  document.addEventListener("pointerenter", e => {
    const link = e.target.closest?.("a");
    if (isSoftLink(link)) prefetch(link.href);
  }, true);

  window.addEventListener("popstate", () => softNavigate(location.href, false));

  // Warm up all 6 top nav tabs silently after initial paint for 0ms switching.
  const warmTopNav = () => {
    for (const a of document.querySelectorAll("nav.nav-pills a")) {
      const p = new URL(a.href, location.href).pathname;
      if (p !== location.pathname) prefetch(p);
    }
  };
  if ("requestIdleCallback" in window) {
    requestIdleCallback(warmTopNav, { timeout: 1500 });
  } else {
    setTimeout(warmTopNav, 400);
  }
})();

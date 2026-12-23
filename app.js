// Arab Health sites — menu, directory read from the clinic system, appointment request form
(function () {
  'use strict';
  var isAr = document.documentElement.lang === 'ar';
  var PHONE = '01113201204';
  // The clinic system still publishes the number this one replaced; the site shows the
  // current number wherever the system's copy of it is drawn.
  var PHONE_ALIASES = { '01040026961': PHONE };
  // The address the clinics use on the site, in their own words: the complex name on the first
  // line, the street address on the second. The system's copy of it is a single dashed line, so
  // the Arabic pages show this text instead.
  var ADDRESS_AR_LINES = ['مجمع اراب هيلث الطبي', 'تقاطع شارع ١٠٥ مع شارع ١٥٤ - امام المطافي. المعادي، القاهرة'];
  var ADDRESS_AR = ADDRESS_AR_LINES.join('\n');
  function shownPhone(p) {
    var v = val(p);
    return PHONE_ALIASES[v] || v;
  }

  /* ---------------- menu ---------------- */
  var toggle = document.querySelector('.menu-toggle');
  var nav = document.getElementById('site-nav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  /* ---------------- directory (branches, doctors, schedules) ----------------
     Read-only from the clinic system's public endpoint. Cached in the browser
     for ten minutes so page loads do not hit their server every time; if the
     system cannot be reached the last copy is used when it is under a day old,
     and otherwise a clear message is shown instead of an empty list. */
  var ENDPOINT = document.body.getAttribute('data-ah-directory') || '';
  // The clinic's own published facts, used only where the system returns nothing yet.
  var PUBS = window.AH_PUBLISHED || null;

  // Show the published address and hours straight away, so the page never sits empty
  // while the system answers; the system's own values replace them when they arrive.
  function prefillPublished() {
    if (!PUBS) return;
    var fields = document.querySelectorAll('[data-ah-field]');
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i], which = f.getAttribute('data-ah-field');
      var v = '';
      if (which === 'address') v = pick(val(PUBS.address_ar), val(PUBS.address_en));
      if (which === 'hours') v = pick(val(PUBS.hours_ar), val(PUBS.hours_en));
      if (v && !val(f.textContent).replace('…', '')) f.textContent = v;
    }
  }
  prefillPublished();
  // How long a cached copy counts as current. Short on purpose: a doctor published in the
  // system has to appear on an ordinary refresh, not after the visitor clears their cache.
  var TTL = 60 * 1000;
  var STALE = 24 * 60 * 60 * 1000;
  // v2: the old key is ignored on purpose, so a browser that cached an empty directory
  // before a doctor was published fetches the live one on its next ordinary refresh.
  var CACHE_KEY = 'ah-directory-v2';
  var OLD_CACHE_KEYS = ['ah-directory-v1'];
  // True when the system could not be reached and a cached copy is standing in.
  var OFFLINE = false;
  // True when the copy just painted came from the cache rather than the system.
  var FROM_CACHE = false;
  var DAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  var DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';


  // A phone typed on an Arabic keyboard arrives in Arabic-Indic digits. Accept both sets and
  // send Latin digits, so the same number reaches reception whichever keyboard the visitor used.
  function latinDigits(str) {
    return String(str == null ? '' : str)
      .replace(/[\u0660-\u0669]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); })
      .replace(/[\u06F0-\u06F9]/g, function (c) { return String(c.charCodeAt(0) - 0x06F0); })
      .replace(/[\u066B\u066C]/g, '.')
      .replace(/[^0-9+]/g, '');
  }
  function arDigits(s) {
    return String(s).replace(/[0-9]/g, function (d) { return AR_DIGITS.charAt(+d); });
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function val(v) { return v === undefined || v === null ? '' : String(v).trim(); }
  // A field that should be English but holds Arabic text is not an English value: the system's
  // branch form can carry the Arabic address in both language fields.
  function hasArabic(v) { return /[\u0600-\u06FF]/.test(val(v)); }
  function pick(ar, en) { return (!isAr && val(en)) ? en : ar; }
  function str(o, a, b) { return pick(val(o[a]), b ? val(o[b]) : ''); }

  (function dropOldCaches() {
    try { OLD_CACHE_KEYS.forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {}
  })();
  function readCache(maxAge) {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || !o.at || !o.data || (Date.now() - o.at) > maxAge) return null;
      return o.data;
    } catch (e) { return null; }
  }
  function writeCache(data) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data: data })); } catch (e) {}
  }
  function fetchLive() {
    return fetch(ENDPOINT, { headers: { Accept: 'application/json' }, mode: 'cors', cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('http ' + r.status);
        return r.json();
      })
      .then(function (d) {
        if (!d || typeof d !== 'object') throw new Error('bad body');
        return d;
      });
  }
  function load() {
    var fresh = readCache(TTL);
    if (fresh) { FROM_CACHE = true; return Promise.resolve(fresh); }
    FROM_CACHE = false;
    return fetchLive()
      .then(function (d) {
        writeCache(d);
        OFFLINE = false;
        return d;
      })
      .catch(function (err) {
        var stale = readCache(STALE);
        if (stale) { OFFLINE = true; return stale; }
        throw err;
      });
  }
  // What the page draws, as a value that changes when the system publishes something new.
  function snapshotId(d) {
    var ids = (Array.isArray(d.doctors) ? d.doctors : []).map(function (x) { return val(x.id); }).join(',');
    return [val(d.updated_at), ids, (Array.isArray(d.specialties) ? d.specialties.length : 0),
      (Array.isArray(d.branches) ? d.branches.length : 0)].join('|');
  }

  function dayIndex(d, conv) {
    if (d === undefined || d === null) return null;
    var s = String(d).trim();
    if (s && !/^\d+$/.test(s)) {
      var names = {
        sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
        'الأحد': 0, 'الاحد': 0, 'الإثنين': 1, 'الاثنين': 1, 'الثلاثاء': 2,
        'الأربعاء': 3, 'الاربعاء': 3, 'الخميس': 4, 'الجمعة': 5, 'السبت': 6
      };
      var k = s.toLowerCase();
      return (k in names) ? names[k] : null;
    }
    var n = parseInt(s, 10);
    if (isNaN(n)) return null;
    if (conv === 'sunday0') return ((n % 7) + 7) % 7;
    return n % 7; // iso: 1 Monday … 6 Saturday, 7 Sunday
  }
  function dayName(i) { return i === null ? '' : (isAr ? DAYS_AR[i] : DAYS_EN[i]); }

  function time(t) {
    var m = /^(\d{1,2}):(\d{2})/.exec(val(t));
    if (!m) return val(t);
    var h = +m[1], mi = m[2];
    if (h === 24) return isAr ? '١٢ منتصف الليل' : '12 AM';
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    var s = h12 + (mi === '00' ? '' : ':' + mi);   // 10 AM, not 10:00 AM; 10:30 keeps its minutes
    if (isAr) s = arDigits(s);
    return s + ' ' + (h < 12 ? (isAr ? 'صباحاً' : 'AM') : (isAr ? 'مساءً' : 'PM'));
  }
  function span(from, to) {
    if (!val(from) && !val(to)) return '';
    if (!val(to)) return time(from);
    return time(from) + ' – ' + time(to);
  }

  // rows of {day, from, to, closed} -> short lines, in the visitor's language:
  //   all seven days alike  -> "Daily · 10 AM – 11 PM" / "يومياً · ١٠ ص – ١١ م"
  //   consecutive days alike -> one range, never a list of seven
  //   a closed day           -> "Closed Friday" / "الجمعة مغلق"
  function groups(rows, conv) {
    var map = {}, order = [], dayLabel = {};
    (rows || []).forEach(function (r) {
      if (!r) return;
      var i = dayIndex(r.day !== undefined ? r.day : r.weekday, conv);
      var nm = isAr ? (val(r.day_ar) || val(r.day_en)) : (val(r.day_en) || val(r.day_ar));
      if (i !== null && nm) dayLabel[i] = nm;
      var closed = (r.closed === true) || (!val(r.from) && !val(r.to));
      var txt = closed ? '' : span(r.from, r.to);
      if (i === null && !txt) return;
      var key = closed ? 'closed' : txt;
      if (!map[key]) { map[key] = { days: [], text: txt, closed: closed }; order.push(key); }
      if (i !== null && map[key].days.indexOf(i) === -1) map[key].days.push(i);
    });
    var out = order.map(function (k) {
      var g = map[k];
      g.days.sort(function (a, b) {
        var oa = isAr ? a : ((a + 6) % 7), ob = isAr ? b : ((b + 6) % 7);
        return oa - ob;
      });
      var label = '', names = '';
      if (g.days.length === 7) {
        // open every day: name the weekdays instead of saying "7 days"
        label = g.closed ? (isAr ? 'مغلق يومياً' : 'Closed every day')
          : (isAr ? 'السبت · الأحد · الاثنين\nالثلاثاء · الأربعاء · الخميس\nالجمعة'
                  : 'Saturday · Sunday · Monday\nTuesday · Wednesday · Thursday\nFriday');
      } else if (g.days.length) {
        var runs = [], start = g.days[0], prev = g.days[0];
        for (var j = 1; j < g.days.length; j++) {
          if (g.days[j] === prev + 1) { prev = g.days[j]; continue; }
          runs.push([start, prev]); start = prev = g.days[j];
        }
        runs.push([start, prev]);
        var dn = function (i) { return dayLabel[i] || dayName(i); };
        names = runs.map(function (r) {
          return r[0] === r[1] ? dn(r[0]) : dn(r[0]) + ' – ' + dn(r[1]);
        }).join(isAr ? '، ' : ', ');
        label = g.closed ? (isAr ? names + ' مغلق' : 'Closed ' + names) : names;
      }
      var firstIdx = g.days.length ? (isAr ? g.days[0] : ((g.days[0] + 6) % 7)) : 99;
      return { label: label, text: g.closed ? '' : g.text, first: firstIdx };
    }).sort(function (a, b) { return a.first - b.first; });
    return out;
  }

  function branchesOf(d) {
    return (Array.isArray(d.branches) ? d.branches : []).filter(function (b) {
      return b && (val(b.name_ar) || val(b.name) || val(b.name_en));
    });
  }
  function branchName(b) { return pick(val(b.name_ar) || val(b.name), val(b.name_en)); }
  // The clinic's English street address for the Maadi branch. The system's branch form can hold
  // the Arabic address in the English field too, so an English page shows this instead of Arabic.
  // The English address, in the same two-line shape as the Arabic one.
  var ADDRESS_EN_LINES = ['Arab Health Medical Hub', 'Intersection of Street 105 and Street 154, Opposite the Fire Station, Maadi, Cairo, Egypt.'];
  var ADDRESS_EN = ADDRESS_EN_LINES.join('\n');
  // Which branch that English address belongs to: the one the page was built with.
  var PUB_BRANCH_ID = (PUBS && Array.isArray(PUBS.branches) && PUBS.branches.length === 1)
    ? PUBS.branches[0].id : null;
  function branchAddress(b) {
    var ar = val(b.address_ar) || val(b.address);
    var en = val(b.address_en);
    if (hasArabic(en)) en = '';
    var mine = b.id === undefined || b.id === null || b.id === PUB_BRANCH_ID;
    if (!isAr && !en && mine) en = val(PUBS && PUBS.address_en) || ADDRESS_EN;
    if (isAr) return ADDRESS_AR;
    return ADDRESS_EN;
  }
  // The clinics' own hours, as the owner gave them (21 Dec 2026): open every day, 10:00 to midnight.
  // This is the clinics' opening hours, not a doctor's: a doctor's own days and hours come from
  // the system exactly as they are, so nothing here touches the doctor lists or the booking popup.
  var CLINIC_HOURS = [0, 1, 2, 3, 4, 5, 6].map(function (d) {
    return { day: d, from: '10:00', to: '24:00', closed: false };
  });
  function hoursOf(b, conv) {
    if (b && b.id !== undefined && b.id !== null && b.id === PUB_BRANCH_ID) return groups(CLINIC_HOURS, conv);
    if (Array.isArray(b.hours) && b.hours.length) return groups(b.hours, conv);
    var t = b.hours_text;
    var s = (t && typeof t === 'object') ? pick(val(t.ar), val(t.en)) : (val(t) || val(b.hours));
    return s ? [{ label: '', text: s, first: 0 }] : [];
  }
  // branches, with the published facts filling only the fields the system leaves empty
  function branchesWithFallback(data) {
    var list = branchesOf(data);
    if (!PUBS || list.length !== 1) return list;
    var b = list[0];
    var out = {
      id: b.id, name_ar: b.name_ar, name_en: b.name_en, phone: b.phone, map_url: b.map_url,
      hours: b.hours, hours_text: b.hours_text, address_ar: b.address_ar, address_en: b.address_en, address: b.address
    };
    // The system holds the Arabic address only today, so an English page falls back to the
    // clinic's own published English address rather than printing Arabic to an English reader.
    if (!val(out.address_ar) && !val(out.address)) out.address_ar = PUBS.address_ar;
    if (!val(out.address_en) || hasArabic(out.address_en)) {
      if (out.id === undefined || out.id === null || out.id === PUB_BRANCH_ID) {
        out.address_en = val(PUBS.address_en) || ADDRESS_EN;
      }
    }
    if (!val(out.phone)) out.phone = PUBS.phone;
    var hasHours = (Array.isArray(out.hours) && out.hours.length) ||
      (out.hours_text && typeof out.hours_text === 'object' && (val(out.hours_text.ar) || val(out.hours_text.en))) ||
      val(out.hours);
    if (!hasHours) out.hours_text = { ar: PUBS.hours_ar, en: PUBS.hours_en };
    if (!val(out.map_url)) out.map_url = PUBS.map_url;
    return [out];
  }

  // a bio arrives as a string from the system and as a string in the published snapshot;
  // older copies held a list of paragraphs. Accept all three.
  function bioText(v) { return Array.isArray(v) ? v.join('\n\n') : val(v); }
  function doctorsOf(d) {
    return (Array.isArray(d.doctors) ? d.doctors : []).filter(function (x) {
      return x && (val(x.name) || val(x.name_ar) || val(x.name_en));
    });
  }
  function doctorName(x) { return pick(val(x.name_ar) || val(x.name), val(x.name_en)); }
  function doctorTitle(x) { return pick(val(x.title_ar) || val(x.title), val(x.title_en)); }
  function doctorSpec(x) { return pick(val(x.specialty_ar) || val(x.specialty), val(x.specialty_en)); }
  function doctorDegree(x) { return pick(val(x.degree_ar), val(x.degree_en)); }
  function doctorSchedule(x, conv) {
    if (Array.isArray(x.hours) && x.hours.length) return groups(x.hours, conv);
    if (Array.isArray(x.schedule)) return groups(x.schedule, conv);
    if (Array.isArray(x.weekdays)) return groups(x.weekdays.map(function (w) { return { day: w }; }), conv);
    return [];
  }


  // The doctor's clinic days one by one: seven items in the visitor's week order,
  // each with its own hours, and a day without hours reads as closed.
  function dayRows(rows, conv) {
    var byDay = {};
    (rows || []).forEach(function (r) {
      if (!r) return;
      var i = dayIndex(r.day !== undefined ? r.day : r.weekday, conv);
      if (i === null) return;
      var nm = isAr ? (val(r.day_ar) || val(r.day_en)) : (val(r.day_en) || val(r.day_ar));
      byDay[i] = { name: nm || dayName(i), from: r.from, to: r.to, closed: (r.closed === true) || !val(r.from) };
    });
    var order = [0, 1, 2, 3, 4, 5, 6];
    if (!isAr) order = [1, 2, 3, 4, 5, 6, 0];
    return order.filter(function (i) { return byDay[i] && !byDay[i].closed; }).map(function (i) {
      var d = byDay[i];
      return { label: d.name, text: time(d.from) + ' – ' + time(d.to), closed: false };
    });
  }

  function doctorDayRows(x, conv) {
    var rows = Array.isArray(x.hours) ? x.hours
      : Array.isArray(x.schedule) ? x.schedule
      : Array.isArray(x.weekdays) ? x.weekdays.map(function (w) { return { day: w }; })
      : [];
    return rows.length ? dayRows(rows, conv) : [];
  }

  function chips(list, cls) {
    var wrap = el('div', cls || 'chips');
    list.forEach(function (g) {
      var c = el('span', 'chip');
      if (g.label) c.appendChild(el('b', null, g.label));
      if (g.text) {
        if (g.label && g.label.indexOf('\n') >= 0) c.appendChild(document.createElement('br'));
        c.appendChild(el('span', null, g.text));
      }
      wrap.appendChild(c);
    });
    return wrap;
  }

  function stateBox(kind, message) {
    var box = el('div', 'state ' + kind);
    box.appendChild(el('p', null, message));
    // Whoever lands here cannot see a doctor or a time, so give them the one thing that still
    // works: the reception number the clinic publishes.
    var line = el('p', 'state-contact');
    line.appendChild(document.createTextNode(isAr ? 'للاستفسار وحجز المواعيد: ' : 'Reception and appointments: '));
    var tel = el('a', null, PHONE);
    tel.href = 'tel:' + PHONE;
    tel.setAttribute('dir', 'ltr');
    line.appendChild(tel);
    box.appendChild(line);
    var row = el('div', 'state-actions');
    var call = el('a', 'btn btn-ghost', isAr ? 'اتصل بنا' : 'Call us');
    call.href = 'tel:' + PHONE;
    var book = el('a', 'btn btn-primary', isAr ? 'أرسل طلب موعد' : 'Send a request');
    book.href = 'book.html';
    row.appendChild(call); row.appendChild(book);
    box.appendChild(row);
    return box;
  }

  function initialOf(name) {
    return name.replace(/^(ا\.|أ\.|د\.|Dr\.?)\s*/i, '').charAt(0) || 'د';
  }
  // The system can advertise a photo URL that does not answer; the card and the popup
  // fall back to the initial rather than showing a broken image.
  function addPhoto(host, src, name, cls) {
    if (!val(src)) { host.appendChild(el('div', 'avatar', initialOf(name))); return; }
    var img = el('img', cls || 'doc-photo');
    img.src = src;
    img.alt = name;
    img.loading = 'lazy';
    img.addEventListener('error', function () {
      if (img.parentNode) img.parentNode.replaceChild(el('div', 'avatar', initialOf(name)), img);
    });
    host.appendChild(img);
  }

  function renderDoctors(host, data, conv, compact, filter) {
    host.textContent = '';
    // The system is the only source for who is on. Nothing else may put a doctor on this page:
    // not the published snapshot and not a saved copy, because neither can know that the clinic
    // took a doctor off the roster. An empty list means an empty list.
    // A saved copy can hold a doctor the clinic has since removed, so a doctor is only ever
    // drawn from an answer the system gave in this page load. A cached paint shows the loading
    // line, and an unreachable system shows the empty state with the reception number.
    var list = (OFFLINE || FROM_CACHE) ? [] : doctorsOf(data).filter(filter || function () { return true; });
    if (!list.length) {
      if (FROM_CACHE && !OFFLINE) {
        host.appendChild(el('p', 'state loading', isAr ? 'جارٍ التحميل…' : 'Loading…'));
      } else {
        host.appendChild(stateBox('empty', isAr
          ? 'الأطباء قيد التحديث.'
          : 'Our doctors list is being updated.'));
      }
      return;
    }
    var branches = branchesWithFallback(data);
    var grid = el('div', compact ? 'doc-grid compact' : 'doc-grid');
    list.forEach(function (x) {
      var card = el('article', 'doc-card');
      var head = el('div', 'doc-head');
      addPhoto(head, val(x.photo) || val(x.photo_url) || val(x.image), doctorName(x), 'doc-photo');
      var info = el('div', 'doc-info');
      info.appendChild(el('h3', null, doctorName(x)));
      var spec = doctorSpec(x);
      var deg = doctorDegree(x);
      if (spec || deg) {
        var tags = el('div', 'doc-tags');
        if (spec) tags.appendChild(el('span', 'badge', spec));
        if (deg) tags.appendChild(el('span', 'doc-degree', deg));
        info.appendChild(tags);
      }
      head.appendChild(info);
      card.appendChild(head);

      if (!compact) {
        var bio = pick(val(x.bio_ar), val(x.bio_en));
        if (bio) {
          var bioBox = el('div', 'doc-bio');
          bio.split(/\n{2,}|\r\n{2,}/).forEach(function (para) {
            if (val(para)) bioBox.appendChild(el('p', null, val(para)));
          });
          card.appendChild(bioBox);
        }
      }

      var bId = x.branch_id !== undefined ? x.branch_id : x.branchId;
      var bName = '';
      if (bId !== undefined && bId !== null) {
        branches.forEach(function (b) { if (String(b.id) === String(bId)) bName = branchName(b); });
      }
      if (!bName) bName = pick(val(x.branch_ar) || val(x.branch), val(x.branch_en));

      var sched = doctorDayRows(x, conv);
      card.appendChild(el('div', 'doc-k', isAr ? 'أيام العيادة' : 'Clinic days'));
      if (sched.length) {
        card.appendChild(chips(sched, 'chips sched days'));
      } else {
        card.appendChild(el('p', 'modal-note', isAr ? 'لم تُحدَّد أيام العيادة بعد.' : 'Clinic days have not been set yet.'));
      }
      if (bName) {
        var line = el('div', 'doc-branch');
        line.appendChild(el('span', 'doc-k', isAr ? 'الفرع: ' : 'Branch: '));
        line.appendChild(el('span', null, bName));
        card.appendChild(line);
      }
      var cta = el('div', 'doc-cta');
      var bookBtn = el('button', 'btn btn-primary', isAr ? 'احجز مع الطبيب' : 'Book with this doctor');
      bookBtn.type = 'button';
      bookBtn.addEventListener('click', function () { openBooking(x, data, conv); });
      cta.appendChild(bookBtn);
      card.appendChild(cta);
      grid.appendChild(card);
    });
    host.appendChild(grid);
  }

  function renderBranches(host, data, conv) {
    host.textContent = '';
    var list = branchesWithFallback(data);
    if (!list.length) {
      host.appendChild(stateBox('empty', isAr
        ? 'لا توجد فروع منشورة في النظام حاليًا. اتصل بنا لمعرفة العنوان والمواعيد.'
        : 'No branches are published in the system at the moment. Call us for the address and hours.'));
      return;
    }
    var grid = el('div', 'branch-grid');
    list.forEach(function (b) {
      var card = el('article', 'branch-card');
      card.appendChild(el('h3', null, branchName(b)));
      var addr = branchAddress(b);
      if (addr) {
        card.appendChild(el('div', 'branch-k', isAr ? 'العنوان' : 'Address'));
        card.appendChild(el('p', 'branch-addr', addr));
        var map = el('a', 'link-more', isAr ? 'افتح في خرائط جوجل' : 'Open in Google Maps');
        // the address is two lines on the page; a maps query wants one
        map.href = val(b.map_url) || ('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(addr.replace(/\n+/g, ' ')));
        map.rel = 'noopener';
        card.appendChild(map);
      }
      var hrs = hoursOf(b, conv);
      if (hrs.length) {
        card.appendChild(el('div', 'branch-k', isAr ? 'مواعيد العمل' : 'Opening hours'));
        card.appendChild(chips(hrs, 'chips sched'));
      }
      var phone = shownPhone(val(b.phone) || val(b.phone_number));
      if (phone) {
        card.appendChild(el('div', 'branch-k', isAr ? 'الهاتف' : 'Phone'));
        var tel = el('a', null, phone);   // numbers stay in Western digits in both languages
        tel.href = 'tel:' + phone;
        tel.dir = 'ltr';
        card.appendChild(tel);
      }
      grid.appendChild(card);
    });
    host.appendChild(grid);
  }

  function fillFacts(data, conv) {
    var b = branchesWithFallback(data)[0];
    var fields = document.querySelectorAll('[data-ah-field]');
    if (!fields.length) return;
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      var which = f.getAttribute('data-ah-field');
      if (!b) { f.textContent = isAr ? 'اتصل بنا' : 'Call us'; continue; }
      if (which === 'address') f.textContent = branchAddress(b) || (isAr ? 'اتصل بنا' : 'Call us');
      if (which === 'hours') {
        var hrs = hoursOf(b, conv);
        // a multi-line label (the weekday lines) puts the hours on their own line
        f.textContent = hrs.length ? hrs.map(function (g) {
          if (!g.label) return g.text;
          return g.label + (g.label.indexOf('\n') >= 0 ? '\n' : ' · ') + g.text;
        }).join(' · ') : (isAr ? 'اتصل بنا' : 'Call us');
      }
      if (which === 'branch') f.textContent = branchName(b);
    }
  }

  function fillBookForm(data, conv) {
    var form = document.getElementById('booking-form');
    if (!form) return;
    var params = new URLSearchParams(location.search);

    var specs = (Array.isArray(data.specialties) ? data.specialties : []).filter(function (s) { return val(s); });
    // the booking page's preferred-time list follows the chosen doctor's real schedule
    var slotSel = form.querySelector('select[name=slot]');
    var docParam = params.get('doctor');
    if (slotSel && docParam) {
      var pool = doctorsOf(data);
      var match = null;
      for (var di = 0; di < pool.length; di++) {
        if (doctorName(pool[di]) === docParam) { match = pool[di]; break; }
      }
      var rows = match ? ((Array.isArray(match.schedule) && match.schedule.length) ? match.schedule
        : (Array.isArray(match.hours) ? match.hours : [])) : [];
      if (rows.length) {
        slotSel.textContent = '';
        var anyOpt = el('option', null, isAr ? 'غير محدد' : 'Not specified');
        anyOpt.value = '';
        slotSel.appendChild(anyOpt);
        rows.forEach(function (r) {
          if (!r || r.closed || !val(r.from)) return;
          var i = dayIndex(r.day !== undefined ? r.day : r.weekday, conv);
          var nm = (isAr ? (val(r.day_ar) || val(r.day_en)) : (val(r.day_en) || val(r.day_ar))) || dayName(i);
          slotsBetween(r.from, r.to, 20).forEach(function (t) {
            var o = el('option', null, nm + ' · ' + time(t));
            o.value = nm + ' ' + t;
            slotSel.appendChild(o);
          });
        });
      }
    }

    var sel = form.querySelector('select[name=specialty]');
    if (sel && specs.length) {
      sel.textContent = '';
      var any = el('option', null, isAr ? 'غير محدد' : 'Not specified');
      any.value = '';
      sel.appendChild(any);
      specs.forEach(function (s) {
        var name = (s && typeof s === 'object')
          ? pick(val(s.ar) || val(s.name_ar) || val(s.name), val(s.en) || val(s.name_en))
          : val(s);
        if (!name) return;
        var o = el('option', null, name);
        o.value = name;
        sel.appendChild(o);
      });
    }
    var wantSpec = params.get('specialty');
    if (sel && wantSpec) {
      for (var i = 0; i < sel.options.length; i++) {
        if (sel.options[i].value === wantSpec) { sel.selectedIndex = i; break; }
      }
    }

    var bSel = form.querySelector('select[name=branch]');
    var branches = branchesWithFallback(data);
    if (bSel && branches.length) {
      bSel.textContent = '';
      branches.forEach(function (b, i) {
        var o = el('option', null, branchName(b));
        o.value = branchName(b);
        if (i === 0) o.selected = true;
        bSel.appendChild(o);
      });
    }
    var doc = params.get('doctor');
    if (doc && form.message && !val(form.message.value)) {
      form.message.value = (isAr ? 'الطبيب: ' : 'Doctor: ') + doc;
    }
  }

  function convention(data) {
    var c = val(data.weekday_convention) || val(data.day_convention) || '';
    if (/0\s*=\s*sun/i.test(c)) return 'sunday0';
    if (/1\s*=\s*mon/i.test(c)) return 'iso';
    return 'iso';
  }

  /* ---------------- specialties: the list and its count, straight from the system ----------------
     The pages carry a baked copy of the list so they read correctly without JavaScript; when the
     system answers, the list and the sentence above it follow the system's own specialties. */
  /* Specialties the clinic asked to take off the site (23 Dec 2026), by their English slug,
     which is the same slug their page address uses. The clinic system still publishes them;
     this is the site-side removal until the system's own list is edited. */
  var SPEC_HIDDEN = {
    'ophthalmology': 1,
    'anesthesia': 1,
    'clinical-pathology': 1,
    'physical-medicine-and-rehabilitation': 1,
    'diagnostic-radiology': 1,
    'neurosurgery': 1,
    'vascular-surgery': 1,
    'cardiothoracic-surgery': 1,
    'plastic-surgery': 1,
    'endodontics': 1,
    'orthodontics': 1,
    'oral-and-maxillofacial-surgery': 1,
    'fixed-prosthodontics': 1,
    'removable-prosthodontics': 1,
    'cosmetic-dentistry': 1,
    'pediatric-dentistry': 1,
    'periodontics': 1,
    'restorative-dentistry': 1,
    'implantology': 1,
    'dental-radiology': 1,
    'audiology': 1
  };
  /* one dental entry only: the system calls it «أسنان عام»; the owner asked for «أسنان» */
  var SPEC_LABEL = { 'general-dentistry': { ar: 'أسنان', en: 'Dentistry' } };
  function specialtyList(data) {
    var raw = (data && Array.isArray(data.specialties)) ? data.specialties : [];
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var s = raw[i], ar = '', en = '';
      if (s && typeof s === 'object') {
        ar = val(s.ar) || val(s.name_ar) || val(s.name);
        en = val(s.en) || val(s.name_en) || ar;
      } else { ar = val(s); en = ar; }
      var name = isAr ? (ar || en) : (en || ar);
      var sk = specSlug(en || ar), lb = SPEC_LABEL[sk];
      if (lb) { ar = lb.ar; en = lb.en; name = isAr ? ar : en; }
      if (name && !SPEC_HIDDEN[sk]) out.push({ name: name, ar: ar || en, en: en || ar, slug: sk, raw: (s && typeof s === 'object') ? s : null });
    }
    return out;
  }
  // "one medical specialty", "two", "3 specialties", "19 specialties" - the count the system holds.
  function specialtySentence(n) {
    if (!n) return '';
    if (isAr) {
      var d = arDigits(String(n));
      var head = n === 1 ? 'تخصص طبي واحد'
        : n === 2 ? 'تخصصان طبيان'
        : (n >= 3 && n <= 10) ? d + ' تخصصات طبية'
        : d + ' تخصصًا طبيًا';
      return head + ' في العيادات الخارجية. اختر التخصص لإرسال طلب موعد.';
    }
    if (n === 1) return '1 medical specialty in the outpatient clinics. Choose a specialty to send an appointment request.';
    return n + ' medical specialties in the outpatient clinics. Choose a specialty to send an appointment request.';
  }
  /* a small icon per specialty, chosen by keyword; the default is a stethoscope */
  function specIcon(name) {
    var n = String(name || '').toLowerCase();
    var P = {
      heart: '<path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9z"/>',
      child: '<circle cx="12" cy="8" r="3.2"/><path d="M6 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/>',
      bone: '<path d="M7 17l10-10"/><circle cx="5.5" cy="18.5" r="2.2"/><circle cx="18.5" cy="5.5" r="2.2"/>',
      tooth: '<path d="M8 4c-2 0-3 1.6-3 3.6 0 3 1.2 4 1.6 7 .2 1.6.6 3.4 1.6 3.4 1.2 0 .8-4 2.8-4s1.6 4 2.8 4c1 0 1.4-1.8 1.6-3.4.4-3 1.6-4 1.6-7C18 5.6 17 4 15 4c-1.4 0-1.8.8-3 .8S9.4 4 8 4z"/>',
      eye: '<path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.6"/>',
      ear: '<path d="M8 9a4 4 0 1 1 8 0c0 2.4-2.4 3-2.4 5.4A3.6 3.6 0 0 1 10 18"/><path d="M11 9a1.6 1.6 0 0 1 3 0"/>',
      brain: '<path d="M9 5.5A3 3 0 0 0 6.2 9 3 3 0 0 0 6 14.5 3 3 0 0 0 9 18.5V5.5z"/><path d="M15 5.5A3 3 0 0 1 17.8 9 3 3 0 0 1 18 14.5 3 3 0 0 1 15 18.5V5.5z"/>',
      drop: '<path d="M12 3.5s5.5 6 5.5 9.8A5.5 5.5 0 0 1 6.5 13.3C6.5 9.5 12 3.5 12 3.5z"/>',
      stomach: '<path d="M8 5v5a5 5 0 0 0 5 5h3a3 3 0 0 1 0 6"/><path d="M8 5h4"/>',
      lung: '<path d="M12 4v9"/><path d="M12 8c-1.6-1.6-4-1.4-5 .6-1 2-1.6 4.6-1.6 6.6 0 1.6 1 2.3 2.4 2.3 1.8 0 4.2-1.4 4.2-4.4"/><path d="M12 8c1.6-1.6 4-1.4 5 .6 1 2 1.6 4.6 1.6 6.6 0 1.6-1 2.3-2.4 2.3-1.8 0-4.2-1.4-4.2-4.4"/>',
      flask: '<path d="M9 4h6"/><path d="M10 4v5.5L6.4 17A2.4 2.4 0 0 0 8.5 20.5h7A2.4 2.4 0 0 0 17.6 17L14 9.5V4"/>',
      apple: '<path d="M12 8c-1-1.6-3.4-1.6-4.6.2-1.4 2.2-.6 6 1.4 8.2 1.2 1.3 2.2 1.3 3.2.5 1 .8 2 .8 3.2-.5 2-2.2 2.8-6 1.4-8.2C15.4 6.4 13 6.4 12 8z"/><path d="M12 8c0-1.6.6-2.6 1.8-3.2"/>',
      head: '<circle cx="12" cy="11" r="6.5"/><path d="M9.5 10.5h.01M14.5 10.5h.01"/><path d="M9.8 14c.7.8 1.4 1.1 2.2 1.1s1.5-.3 2.2-1.1"/>',
      family: '<circle cx="8" cy="8" r="2.6"/><circle cx="16" cy="9" r="2.2"/><path d="M3.5 19c0-2.5 2-4.5 4.5-4.5s4.5 2 4.5 4.5"/><path d="M14 19c0-2 1.4-3.6 3.2-3.6S20 17 20 19"/>',
      knife: '<path d="M5 19l9-9"/><path d="M13 5.5l5.5 5.5-2.2 2.2L10.8 7.7z"/>',
      steth: '<path d="M6 4v5a4 4 0 0 0 8 0V4"/><path d="M10 13v3a4 4 0 0 0 8 0v-2"/><circle cx="18" cy="11" r="2"/>'
    };
    var map = [
      [/قلب|cardio|heart/, 'heart'],
      [/أطفال|حديثي|pediat|neonat|child/, 'child'],
      [/عظام|ortho|bone/, 'bone'],
      [/أسنان|أسنان|dent|tooth/, 'tooth'],
      [/عيون|ophthal|eye/, 'eye'],
      [/أنف|أذن|ent\\b|ear|nose/, 'ear'],
      [/مخ|أعصاب|neuro|brain/, 'brain'],
      [/مسالك|urolog|kidney|نفر/, 'drop'],
      [/هضمي|gastro|stomach|قولون/, 'stomach'],
      [/صدر|pulmo|chest|lung|تنفس/, 'lung'],
      [/غدد|endocrin|هرمون/, 'flask'],
      [/روماتيزم|rheum|مفاصل/, 'bone'],
      [/تغذية|nutrition|diet/, 'apple'],
      [/نفسي|psych|mental/, 'head'],
      [/أسرة|family|طب أسرة/, 'family'],
      [/جلد|derma|skin/, 'head'],
      [/جراح|surg/, 'knife']
    ];
    var key = 'steth';
    for (var i = 0; i < map.length; i++) { if (map[i][0].test(n)) { key = map[i][1]; break; } }
    return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + P[key] + '</svg>';
  }

  // "Pediatrics & Neonatology" -> "pediatrics-and-neonatology": the address of its page
  function specSlug(name) {
    var s = String(name || '').toLowerCase().replace(/&/g, ' and ');
    s = s.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return s || 'specialty';
  }
  function specHref(s) { return (isAr ? '/specialty/' : '/en-specialty/') + (s && s.slug ? s.slug : specSlug(s && s.en)); }

  function specListEl(list) {
    var ul = el('ul', 'spec-list');
    list.forEach(function (s) {
      var li = el('li');
      var a = el('a', 'spec-link', s.name);
      a.href = specHref(s);
      li.appendChild(a);
      ul.appendChild(li);
    });
    return ul;
  }

  function renderSpecialties(data) {
    var list = specialtyList(data);
    var leads = document.querySelectorAll('[data-ah-specialty-lead]');
    for (var i = 0; i < leads.length; i++) {
      var s = specialtySentence(list.length);
      leads[i].textContent = s;
      leads[i].style.display = s ? '' : 'none';
    }
    var grids = document.querySelectorAll('[data-ah-specialty-grid]');
    for (var g = 0; g < grids.length; g++) {
      var grid = grids[g];
      grid.textContent = '';
      if (!list.length) continue;
      grid.appendChild(specListEl(list));
    }
  }

  /* ---------------- one page per specialty: its description, its doctors, its booking ----------
     The address carries the specialty (/specialty/cardiology, /en-specialty/cardiology); the page
     reads the whole list from the system and picks its own entry out of it. Nothing is baked in,
     so a specialty the owner adds or removes in the system is right on the next page load. */
  function specWanted() {
    var attr = document.body.getAttribute('data-ah-spec-slug');
    if (attr) return attr;
    var m = String(location.pathname).match(/\/(?:en-)?specialty\/([^\/]+)\/?$/);
    if (m) return decodeURIComponent(m[1]);
    var q = new URLSearchParams(location.search);
    return specSlug(q.get('s') || q.get('specialty') || '');
  }
  function specFind(list, want) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].slug === want || specSlug(list[i].en) === want || specSlug(list[i].ar) === want || specSlug(list[i].name) === want) return list[i];
    }
    return null;
  }
  function doctorInSpec(x, spec) {
    var a = specSlug(spec.ar), b = specSlug(spec.en);
    var cands = [doctorSpec(x), val(x.specialty_en), val(x.specialty_ar), val(x.specialty), val(x.specialty_name_en), val(x.specialty_name_ar)];
    for (var i = 0; i < cands.length; i++) {
      var c = specSlug(cands[i]);
      if (c && (c === a || c === b)) return true;
    }
    return false;
  }
  function renderSpecialtyPage(data, conv) {
    var list = specialtyList(data);
    var want = specWanted();
    var spec = specFind(list, want);
    var docHost = document.querySelector('[data-ah-spec-doctors]');
    var titleEl = document.querySelector('[data-ah-spec-title]');
    var crumbEl = document.querySelector('[data-ah-spec-crumb]');
    var descEl = document.querySelector('[data-ah-spec-desc]');
    var leadEl = document.querySelector('[data-ah-spec-doclead]');
    var books = document.querySelectorAll('[data-ah-spec-book]');

    if (!spec) {
      if (titleEl) titleEl.textContent = isAr ? 'تخصص غير منشور' : 'Specialty not published';
      if (crumbEl) crumbEl.textContent = isAr ? 'غير متاح' : 'Not available';
      if (descEl) descEl.textContent = isAr
        ? 'هذا التخصص غير منشور في النظام الآن. راجع قائمة التخصصات.'
        : 'This specialty is not published in the system right now. See the list of specialties.';
      if (docHost) {
        docHost.textContent = '';
        docHost.appendChild(stateBox('empty', isAr
          ? 'التخصصات قيد التحديث.'
          : 'Our specialties list is being updated.'));
      }
      for (var k = 0; k < books.length; k++) books[k].style.display = 'none';
      return;
    }

    var name = spec.name;
    document.title = name + ' | ' + (isAr ? 'عيادات أراب هيلث التخصصية' : 'Arab Health Specialized Clinics');
    if (titleEl) titleEl.textContent = name;
    if (crumbEl) crumbEl.textContent = name;
    var can = document.querySelector('link[rel="canonical"]');
    if (!can) { can = document.createElement('link'); can.rel = 'canonical'; document.head.appendChild(can); }
    can.href = location.origin + (isAr ? '/specialty/' : '/en-specialty/') + specSlug(spec.en);
    // the language switch stays on this specialty instead of dropping back to the list
    var langLink = document.querySelector('.actions a.lang');
    if (langLink) langLink.href = (isAr ? '/en-specialty/' : '/specialty/') + specSlug(spec.en);

    // the system's own description when it publishes one; otherwise the clinic line, nothing invented
    var raw = spec.raw || {};
    var desc = isAr
      ? (val(raw.description_ar) || val(raw.desc_ar) || val(raw.description))
      : (val(raw.description_en) || val(raw.desc_en) || val(raw.description));
    if (descEl) {
      if (desc) descEl.textContent = desc;
      else {
        var b = branchesWithFallback(data)[0];
        var where = b ? branchName(b) : (isAr ? 'عيادات أراب هيلث التخصصية' : 'Arab Health Specialized Clinics');
        descEl.textContent = isAr ? 'قسم ' + name + ' في ' + where + '.' : name + ' at ' + where + '.';
      }
    }

    if (docHost) {
      var mine = doctorsOf(data).filter(function (x) { return doctorInSpec(x, spec); });
      if (leadEl) {
        leadEl.textContent = mine.length
          ? (isAr ? 'أطباء هذا التخصص ومواعيد عياداتهم كما هي في النظام.' : 'The doctors in this specialty and their clinic days, as the system has them.')
          : (isAr ? 'الأطباء المنشورون في هذا التخصص.' : 'The doctors published in this specialty.');
      }
      renderDoctors(docHost, data, conv, false, function (x) { return doctorInSpec(x, spec); });
    }
    for (var j = 0; j < books.length; j++) {
      books[j].addEventListener('click', function () { openBookingForSpecialty(name, data, conv); });
    }
  }

  var regions = document.querySelectorAll('[data-ah-region]');
  var specHosts = document.querySelectorAll('[data-ah-specialty-lead],[data-ah-specialty-grid]');
  var onSpecPage = document.body.hasAttribute('data-ah-specialty-page');
  if (ENDPOINT && (regions.length || specHosts.length || onSpecPage || document.getElementById('booking-form'))) {
    var conv = 'iso';
    for (var r = 0; r < regions.length; r++) {
      regions[r].appendChild(el('p', 'state loading', isAr ? 'جارٍ التحميل…' : 'Loading…'));
    }
    var paint = function (data) {
      conv = convention(data);
      for (var i = 0; i < regions.length; i++) {
        var host = regions[i];
        var kind = host.getAttribute('data-ah-region');
        var compact = host.getAttribute('data-ah-compact') === '1';
        if (kind === 'doctors') renderDoctors(host, data, conv, compact);
        if (kind === 'branches') renderBranches(host, data, conv);
      }
      fillFacts(data, conv);
      fillBookForm(data, conv);
      renderSpecialties(data);
      if (document.body.hasAttribute('data-ah-specialty-page')) renderSpecialtyPage(data, conv);
    };
    load().then(function (data) {
      paint(data);
      // A cached copy is painted at once, and the system is asked again in the background:
      // when it has published something new the page repaints itself without a reload.
      if (!FROM_CACHE) return;
      fetchLive().then(function (live) {
        writeCache(live);
        OFFLINE = false;
        // Repaint whatever came back: a cached paint deliberately shows no doctors, so the page
        // must be redrawn from the system's answer even when the two look identical.
        FROM_CACHE = false;
        paint(live);
      }).catch(function () {
        // the cached copy could not be confirmed by the system: draw it as unreachable
        FROM_CACHE = false; OFFLINE = true; paint(data);
      });
    }).catch(function () {
      var msg = isAr
        ? 'تعذّر عرض القائمة الآن. اتصل بنا على 01113201204 أو أرسل طلب موعد وسيتواصل معك فريق الاستقبال.'
        : 'We could not show this list right now. Call us on 01113201204, or send an appointment request and our reception team will contact you.';
      for (var i = 0; i < regions.length; i++) {
        regions[i].textContent = '';
        regions[i].appendChild(stateBox('err', msg));
      }
      var sh = document.querySelector('[data-ah-spec-doctors]');
      if (sh) { sh.textContent = ''; sh.appendChild(stateBox('err', msg)); }
      var fields = document.querySelectorAll('[data-ah-field]');
      for (var j = 0; j < fields.length; j++) fields[j].textContent = isAr ? 'اتصل بنا' : 'Call us';
    });
  }

  /* ---------------- the date field: day/month/year in the page's own language ----------------
     A native date input follows the visitor's device, so an Arabic page could show mm/dd/yyyy.
     This draws the calendar itself: day/month/year, Arabic month names and Arabic-Indic digits
     on an Arabic page, Latin digits on an English one, and the same calendar in both. */
  var MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var WD_AR = ['سبت', 'أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'];      // week starts Saturday
  var WD_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];                 // week starts Monday

  function two(n) { return (n < 10 ? '0' : '') + n; }
  function isoOf(d) { return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); }
  function displayOf(d) {
    var s = d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear();
    return isAr ? arDigits(s) : s;
  }
  function startOfToday() { var n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }

  function initDateField() {
    var input = document.getElementById('day');
    var pop = document.getElementById('date-pop');
    var iso = document.getElementById('day-iso');
    if (!input || !pop) return;
    var today = startOfToday();
    var view = new Date(today.getFullYear(), today.getMonth(), 1);
    var chosen = null;

    function paint() {
      pop.textContent = '';
      var head = el('div', 'dp-head');
      var prev = el('button', 'dp-nav', isAr ? '›' : '‹');
      var next = el('button', 'dp-nav', isAr ? '‹' : '›');
      prev.type = 'button'; next.type = 'button';
      prev.setAttribute('aria-label', isAr ? 'الشهر السابق' : 'Previous month');
      next.setAttribute('aria-label', isAr ? 'الشهر التالي' : 'Next month');
      var months = isAr ? MONTHS_AR : MONTHS_EN;
      var title = el('div', 'dp-title', months[view.getMonth()] + ' ' + (isAr ? arDigits(view.getFullYear()) : view.getFullYear()));
      head.appendChild(prev); head.appendChild(title); head.appendChild(next);
      pop.appendChild(head);

      var grid = el('div', 'dp-grid');
      (isAr ? WD_AR : WD_EN).forEach(function (w) { grid.appendChild(el('span', 'dp-wd', w)); });
      var first = new Date(view.getFullYear(), view.getMonth(), 1);
      var offset = isAr ? ((first.getDay() + 1) % 7) : ((first.getDay() + 6) % 7);   // Sat = 0 for Arabic, Mon = 0 for English
      for (var i = 0; i < offset; i++) grid.appendChild(el('span', 'dp-pad'));
      var last = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
      for (var d = 1; d <= last; d++) {
        (function (day) {
          var date = new Date(view.getFullYear(), view.getMonth(), day);
          var b = el('button', 'dp-day', isAr ? arDigits(day) : String(day));
          b.type = 'button';
          if (date < today) { b.disabled = true; b.className += ' off'; }
          if (chosen && isoOf(date) === isoOf(chosen)) b.className += ' on';
          else if (isoOf(date) === isoOf(today)) b.className += ' today';
          b.addEventListener('click', function () {
            chosen = date;
            input.value = displayOf(date);
            if (iso) iso.value = isoOf(date);
            close();
          });
          grid.appendChild(b);
        })(d);
      }
      pop.appendChild(grid);

      var foot = el('div', 'dp-foot');
      var clear = el('button', 'dp-clear', isAr ? 'مسح' : 'Clear');
      clear.type = 'button';
      clear.addEventListener('click', function () {
        chosen = null; input.value = ''; if (iso) iso.value = ''; close();
      });
      foot.appendChild(clear);
      pop.appendChild(foot);

      prev.addEventListener('click', function () { view = new Date(view.getFullYear(), view.getMonth() - 1, 1); paint(); });
      next.addEventListener('click', function () { view = new Date(view.getFullYear(), view.getMonth() + 1, 1); paint(); });
    }

    function open() {
      if (chosen) view = new Date(chosen.getFullYear(), chosen.getMonth(), 1);
      paint();
      pop.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      document.addEventListener('mousedown', outside, true);
      document.addEventListener('keydown', onKey);
    }
    function close() {
      pop.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      document.removeEventListener('mousedown', outside, true);
      document.removeEventListener('keydown', onKey);
    }
    function outside(e) { if (!pop.contains(e.target) && e.target !== input && !input.parentNode.contains(e.target)) close(); }
    function onKey(e) { if (e.key === 'Escape') { close(); input.focus(); } }

    input.addEventListener('click', open);
    input.addEventListener('focus', open);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  }
  initDateField();

  /* ---------------- appointment request form ---------------- */
  var form = document.getElementById('booking-form');
  if (!form) return;

  var endpoint = form.getAttribute('data-endpoint');
  var ok = document.getElementById('result-ok');
  var err = document.getElementById('result-err');
  var btn = form.querySelector('button[type=submit]');

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (ok) ok.className = 'result';
    if (err) err.className = 'result';

    var data = {
      name: form.name.value.trim(),
      phone: latinDigits(form.phone.value.trim())
    };
    var specialty = form.specialty.value;
    var branch = form.branch ? form.branch.value : '';
    var dayText = form.day.value;
    var dayIso = (form['day-iso'] && form['day-iso'].value) || '';
    var day = dayText;
    var slot = form.slot.value;
    var message = form.message.value.trim();

    var parts = [];
    if (specialty) parts.push((isAr ? 'التخصص: ' : 'Specialty: ') + specialty);
    if (branch) parts.push((isAr ? 'الفرع: ' : 'Branch: ') + branch);
    if (day) parts.push((isAr ? 'اليوم المفضل: ' : 'Preferred day: ') + day);
    if (slot) parts.push((isAr ? 'الوقت المفضل: ' : 'Preferred time: ') + slot);
    if (message) parts.push((isAr ? 'ملاحظات: ' : 'Notes: ') + message);

    data.specialty = specialty;
    data.preferred_date = dayIso || '';
    data.notes = parts.join(' | ');

    btn.disabled = true;
    var label = btn.textContent;
    btn.textContent = isAr ? 'جارٍ الإرسال…' : 'Sending…';

    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(data)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        return { status: res.status, body: body };
      });
    }).then(function (r) {
      if (r.status >= 200 && r.status < 300) {
        if (ok) {
          var ref = r.body && r.body.id ? ' ' + (isAr ? 'رقم الطلب: ' : 'Request number: ') + r.body.id : '';
          ok.textContent = (isAr
            ? 'تم إرسال طلبك. سيتواصل معك فريق الاستقبال لتأكيد الموعد.'
            : 'Your request has been sent. Our reception team will contact you to confirm the appointment.') + ref;
          ok.className = 'result ok';
        }
        form.reset();
      } else {
        throw new Error('bad status ' + r.status);
      }
    }).catch(function () {
      if (err) {
        err.textContent = isAr
          ? 'تعذّر إرسال الطلب. راجع الاسم ورقم الموبايل وحاول مرة أخرى، أو اتصل بنا على 01113201204.'
          : 'The request could not be sent. Check the name and mobile number and try again, or call us on 01113201204.';
        err.className = 'result err';
      }
    }).then(function () {
      btn.disabled = false;
      btn.textContent = label;
    });
  });

  /* ---------------- booking popup ----------------
     Opens over the doctors list, keeps the page where it was, and sends the same
     appointment request the booking page sends. */
  var modal = null, modalScrollY = 0;

  function onEscKey(e) { if (e.key === 'Escape') closeBooking(); }

  function closeBooking() {
    if (!modal) return;
    modal.parentNode.removeChild(modal);
    modal = null;
    document.body.style.overflow = '';
    document.removeEventListener('keydown', onEscKey);
    window.scrollTo(0, modalScrollY);
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function slotsBetween(from, to, step) {
    var a = /^(\d{1,2}):(\d{2})/.exec(val(from)), b = /^(\d{1,2}):(\d{2})/.exec(val(to));
    if (!a || !b) return [];
    var gap = step || 30;
    var out = [], t = (+a[1]) * 60 + (+a[2]), end = (+b[1]) * 60 + (+b[2]);
    while (t + gap <= end) { out.push(pad2(Math.floor(t / 60)) + ':' + pad2(t % 60)); t += gap; }
    return out;
  }

  function nextDateFor(dayIndex, conv) {
    var today = new Date();
    var iso = today.getDay() === 0 ? 7 : today.getDay();          // 1 Monday .. 7 Sunday
    var target = conv === 'sunday0' ? (dayIndex === 0 ? 7 : dayIndex) : (dayIndex === 0 ? 7 : dayIndex);
    var delta = (target - iso + 7) % 7;
    var d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + delta);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function openBookingForSpecialty(name, data, conv) {
    openBooking({ __spec: name }, data, conv);
  }
  function openBooking(doc, data, conv) {
    if (modal) return;
    var specOnly = val(doc && doc.__spec);
    modalScrollY = window.scrollY || window.pageYOffset || 0;

    var overlay = el('div', 'modal');
    var card = el('div', 'modal-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');

    var head = el('div', 'modal-head');
    if (!specOnly) addPhoto(head, val(doc.photo) || val(doc.photo_url) || val(doc.image), doctorName(doc), 'modal-photo');
    var info = el('div', 'modal-info');
    info.appendChild(el('h2', null, specOnly || doctorName(doc)));
    var spec = specOnly || doctorSpec(doc);
    var deg = doctorDegree(doc);
    if (spec || deg) {
      var tags = el('div', 'doc-tags');
      if (spec) tags.appendChild(el('span', 'badge', spec));
      if (deg) tags.appendChild(el('span', 'doc-degree', deg));
      info.appendChild(tags);
    }
    head.appendChild(info);
    var closeBtn = el('button', 'modal-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', isAr ? 'إغلاق' : 'Close');
    closeBtn.addEventListener('click', closeBooking);
    head.appendChild(closeBtn);
    card.appendChild(head);

    var body = el('div', 'modal-body');
    var branches = branchesWithFallback(data);
    var bId = doc.branch_id !== undefined ? doc.branch_id : doc.branchId;
    var mine = branches.filter(function (b) { return bId === undefined || bId === null || String(b.id) === String(bId); });
    if (!mine.length) mine = branches;

    // branches
    body.appendChild(el('div', 'modal-k', isAr ? 'الفروع' : 'Branches'));
    var branchBox = el('div', 'modal-branches');
    mine.forEach(function (b) {
      branchBox.appendChild(el('span', 'chip', branchName(b)));
    });
    body.appendChild(branchBox);

    // the days are offered once, as the choices below, not listed twice
    var hours = Array.isArray(doc.hours) ? doc.hours.filter(function (r) { return r && !r.closed && val(r.from); }) : [];
    var allHours = (Array.isArray(doc.schedule) && doc.schedule.length) ? doc.schedule : (Array.isArray(doc.hours) ? doc.hours : []);
    var openRows = dayRows(allHours, conv);
    if (!openRows.length && !specOnly) {
      body.appendChild(el('p', 'modal-note', isAr
        ? 'لم تُحدَّد أيام عيادة لهذا الطبيب بعد. أرسل طلبك وسيتواصل معك فريق الاستقبال لتحديد الموعد.'
        : 'Clinic days have not been set for this doctor yet. Send your request and our reception team will agree a time with you.'));
    }

    // the request form
    var form = el('form', 'modal-form');
    form.noValidate = true;

    function field(labelText, control) {
      var w = el('label', 'modal-field');
      w.appendChild(el('span', null, labelText));
      w.appendChild(control);
      return w;
    }

    var branchSel = el('select', null);
    branchSel.name = 'branch';
    mine.forEach(function (b) {
      var o = el('option', null, branchName(b));
      o.value = branchName(b);
      branchSel.appendChild(o);
    });
    if (mine.length > 1) form.appendChild(field(isAr ? 'الفرع' : 'Branch', branchSel));

    // days as visible options: one at a time, taken from the system's own schedule when it has one
    var schedRows = (Array.isArray(doc.schedule) && doc.schedule.length) ? doc.schedule : allHours;
    var openDays = [];
    schedRows.forEach(function (r) {
      if (!r || r.closed || !val(r.from)) return;
      var i = dayIndex(r.day !== undefined ? r.day : r.weekday, conv);
      var nm = isAr ? (val(r.day_ar) || val(r.day_en)) : (val(r.day_en) || val(r.day_ar));
      if (!nm) nm = dayName(i);
      openDays.push({ idx: i, name: nm, from: r.from, to: r.to });
    });

    var chosenDay = null, chosenSlot = '';
    var timeOffered = false;
    var note = el('p', 'modal-note', isAr
      ? 'اختر اليوم وسيتواصل معك فريق الاستقبال لتأكيد الوقت.'
      : 'Pick a day and our reception team will call you to confirm the time.');

    /* Availability comes from the clinic system, never from this page: a time is only shown
       when the system says it is free. If that route cannot answer, the popup falls back to
       the doctor's days alone and the booking goes in as a request for that day. */
    var AVAIL = (function () {
      var b = document.body.getAttribute('data-ah-booking') || '';
      return b ? b.replace(/appointment-requests\/?$/, 'availability') : '';
    })();
    function fetchAvail(params) {
      if (!AVAIL) return Promise.reject(new Error('no route'));
      var q = [];
      for (var k in params) if (params.hasOwnProperty(k)) q.push(encodeURIComponent(k) + '=' + encodeURIComponent(params[k]));
      return fetch(AVAIL + '?' + q.join('&'), { headers: { Accept: 'application/json' }, mode: 'cors' })
        .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); });
    }
    function pickTimes(payload) {
      if (!payload) return null;
      var cands = [payload.times, payload.slots, payload.available_times, payload.free_times, payload.availability];
      for (var i = 0; i < cands.length; i++) {
        if (!Array.isArray(cands[i])) continue;
        return cands[i].map(function (x) {
          if (typeof x === 'string') return x.slice(0, 5);
          if (!x) return '';
          return val(x.time || x.slot || x.start || x.at).slice(0, 5);
        }).filter(function (x) { return /^\d{2}:\d{2}$/.test(x); });
      }
      return null;
    }
    // one day's free times, grouped as the system groups them (morning / evening sessions)
    function pickSessions(payload) {
      if (!payload) return null;
      if (Array.isArray(payload.sessions) && payload.sessions.length) {
        var out = [];
        payload.sessions.forEach(function (s) {
          if (!s || !Array.isArray(s.times)) return;
          var times = s.times.map(function (x) {
            return typeof x === 'string' ? x.slice(0, 5) : val(x && (x.time || x.slot)).slice(0, 5);
          }).filter(function (x) { return /^[0-9][0-9]:[0-9][0-9]$/.test(x); });
          if (times.length) out.push({ label: val(s.label) || '', times: times });
        });
        return out.length ? out : null;
      }
      var flat = pickTimes(payload);
      return flat && flat.length ? [{ label: '', times: flat }] : null;
    }
    function pickDays(payload) {
      if (!payload) return null;
      var arr = (payload.week && Array.isArray(payload.week.days)) ? payload.week.days
        : (payload.days || payload.week || payload.availability);
      if (!Array.isArray(arr)) return null;
      var out = {};
      arr.forEach(function (d) {
        if (!d) return;
        var dt = val(d.date || d.day_date);
        if (!dt) return;
        var flag = d.available;
        if (flag === undefined) flag = d.is_available;
        if (flag === undefined) flag = d.open;
        var free = d.free_count !== undefined ? d.free_count : (d.count !== undefined ? d.count : d.free);
        out[dt] = { available: flag === undefined ? true : !!flag, free: free };
      });
      return out;
    }

    var dayBox = el('div', 'options');
    var dayButtons = [];
    var AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    var EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    // the next seven real dates the doctor sits, each with its own date on the button
    var byIdx = {};
    schedRows.forEach(function (r) {
      if (!r || r.closed || !val(r.from)) return;
      var i = dayIndex(r.day !== undefined ? r.day : r.weekday, conv);
      if (i === null) return;
      byIdx[i] = { from: r.from, to: r.to };
    });
    function isoDate(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
    function dateLabel(d) {
      var native = d.getDay();
      if (isAr) return (DAYS_AR[native] || '') + ' ' + arDigits(String(d.getDate())) + '/' + arDigits(String(d.getMonth() + 1));
      return (DAYS_EN[native] || '').slice(0, 3) + ' ' + d.getDate() + ' ' + EN_MONTHS[d.getMonth()];
    }
    var dates = [];
    var startD = new Date();
    startD.setHours(0, 0, 0, 0);
    for (var dn = 0; dn < 7; dn++) {
      var dd = new Date(startD.getFullYear(), startD.getMonth(), startD.getDate() + dn);
      var native = dd.getDay();
      var idx = conv === 'sunday0' ? native : (native === 0 ? 7 : native);
      var row = byIdx[idx];
      if (!row) continue;
      dates.push({ date: dd, iso: isoDate(dd), idx: idx, native: native, from: row.from, to: row.to, name: dateLabel(dd) });
    }

    if (dates.length) {
      dates.forEach(function (item) {
        var b = el('button', 'opt');
        b.type = 'button';
        b.appendChild(el('b', null, dateLabel(item.date)));
        b.appendChild(el('span', null, time(item.from) + ' – ' + time(item.to)));
        b.__date = item.iso;
        b.__item = item;
        b.addEventListener('click', function () {
          chosenDay = item;
          dayButtons.forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
          loadTimes();
          updateSend();
        });
        dayButtons.push(b);
        dayBox.appendChild(b);
      });
      var dayField = el('div', 'modal-field');
      dayField.appendChild(el('span', null, isAr ? 'اليوم' : 'Day'));
      dayField.appendChild(dayBox);
      form.appendChild(dayField);

      var timeField = el('div', 'modal-field');
      timeField.appendChild(el('span', null, isAr ? 'الوقت' : 'Time'));
      var timeBox = el('div', 'options');
      timeField.appendChild(timeBox);
      form.appendChild(timeField);
      timeField.style.display = 'none';

      var loadTimes = function () {
        timeBox.textContent = '';
        chosenSlot = '';
        timeOffered = false;
        note.textContent = isAr
          ? 'اختر اليوم وسيتواصل معك فريق الاستقبال لتأكيد الوقت.'
          : 'Pick a day and our reception team will call you to confirm the time.';
        timeField.style.display = 'none';
        if (!chosenDay) { updateSend(); return; }
        fetchAvail({ doctor_id: doc.id, date: chosenDay.iso }).then(function (payload) {
          var sessions = pickSessions(payload);
          if (!sessions) { updateSend(); return; }
          drawTimes(sessions);
        }).catch(function () { updateSend(); });
      };

      var drawTimes = function (sessions) {
        timeBox.textContent = '';
        chosenSlot = '';
        timeOffered = true;
        note.textContent = isAr
          ? 'الوقت المعروض متاح فعلاً؛ يُؤكَّد الموعد بمجرد الإرسال.'
          : 'The times shown are free right now; your appointment is confirmed as soon as you send it.';
        timeField.style.display = '';
        var buckets = sessions.map(function (s) { return { label: s.label, slots: s.times }; });
        var seg = el('div', 'seg');
        var list = el('div', 'options');
        var render = function (bucket, btn) {
          [].slice.call(seg.children).forEach(function (x) { x.setAttribute('aria-pressed', x === btn ? 'true' : 'false'); });
          list.textContent = '';
          chosenSlot = '';
          bucket.slots.forEach(function (x) {
            var b = el('button', 'opt', time(x));
            b.type = 'button';
            b.addEventListener('click', function () {
              chosenSlot = x;
              [].slice.call(list.children).forEach(function (y) { y.setAttribute('aria-pressed', y === b ? 'true' : 'false'); });
              updateSend();
            });
            list.appendChild(b);
          });
          updateSend();
        };
        if (buckets.length === 1) {
          render(buckets[0], null);
        } else {
          buckets.forEach(function (bucket, i) {
            var tb = el('button', 'seg-btn', bucket.label || (isAr ? 'مواعيد' : 'Times'));
            tb.type = 'button';
            tb.addEventListener('click', function () { render(bucket, tb); });
            seg.appendChild(tb);
            if (i === 0) render(bucket, tb);
          });
          timeBox.appendChild(seg);
        }
        timeBox.appendChild(list);
      };

      // the flags for the same window: one week per end of it, merged by date
      if (AVAIL) {
        var lastD = dates[dates.length - 1].date;
        var weeks = [isoDate(startD), isoDate(lastD)].filter(function (v, i, a) { return a.indexOf(v) === i; });
        Promise.all(weeks.map(function (w) {
          return fetchAvail({ doctor_id: doc.id, week: w }).catch(function () { return null; });
        })).then(function (payloads) {
          var flags = {};
          payloads.forEach(function (pl) {
            var days = pickDays(pl);
            if (!days) return;
            for (var k in days) if (days.hasOwnProperty(k)) flags[k] = days[k];
          });
          dayButtons.forEach(function (b) {
            var info = flags[b.__date];
            if (!info) return;
            if (!info.available) {
              b.disabled = true;
              b.classList.add('off');
              b.setAttribute('aria-disabled', 'true');
            }
          });
        }).catch(function () {});
      }
    }

    var nameIn = el('input', null); nameIn.type = 'text'; nameIn.name = 'name'; nameIn.required = true;
    nameIn.autocomplete = 'name';
    form.appendChild(field(isAr ? 'الاسم' : 'Your name', nameIn));

    var phoneIn = el('input', null); phoneIn.type = 'tel'; phoneIn.name = 'phone'; phoneIn.required = true;
    phoneIn.autocomplete = 'tel'; phoneIn.dir = 'ltr';
    form.appendChild(field(isAr ? 'رقم الموبايل' : 'Mobile number', phoneIn));

    var note = el('p', 'modal-note', '');
    form.appendChild(note);

    var submit = el('button', 'btn btn-primary', isAr ? 'أرسل الطلب' : 'Send the request');
    submit.type = 'submit';
    submit.disabled = true;
    form.appendChild(submit);

    function updateSend() {
      var needsDay = openDays.length > 0;
      var ready = !!nameIn.value.trim() && !!latinDigits(phoneIn.value.trim())
        && (!needsDay || !!chosenDay)
        && (!timeOffered || !!chosenSlot);
      submit.disabled = !ready;
    }
    nameIn.addEventListener('input', updateSend);
    phoneIn.addEventListener('input', updateSend);

    var result = el('p', 'result');
    form.appendChild(result);

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var booking = document.body.getAttribute('data-ah-booking') || '';
      if (!booking) return;
      var chosen = chosenDay;
      var slot = chosenSlot;
      var parts = [];
      if (!specOnly) parts.push((isAr ? 'الطبيب: ' : 'Doctor: ') + doctorName(doc));
      if (spec) parts.push((isAr ? 'التخصص: ' : 'Specialty: ') + spec);
      parts.push((isAr ? 'الفرع: ' : 'Branch: ') + branchSel.value);
      if (chosen) parts.push((isAr ? 'اليوم: ' : 'Day: ') + chosen.name);
      if (slot) parts.push((isAr ? 'الوقت: ' : 'Time: ') + slot);
      // the portal books on doctor_id + pref_date + pref_time (H:i); the rest stays as the request text
      var prefDate = chosen && chosen.iso ? chosen.iso : '';
      var payload = {
        name: nameIn.value.trim(),
        phone: latinDigits(phoneIn.value.trim()),
        specialty: spec || '',
        doctor_id: doc.id,
        pref_date: prefDate,
        pref_time: slot || '',
        preferred_date: prefDate,
        notes: parts.join(' | ')
      };
      if (!payload.name || !payload.phone) {
        result.className = 'result err';
        result.textContent = isAr ? 'الاسم ورقم الموبايل مطلوبان.' : 'Your name and mobile number are required.';
        return;
      }
      submit.disabled = true;
      var lbl = submit.textContent;
      submit.textContent = isAr ? 'جارٍ الإرسال…' : 'Sending…';
      fetch(booking, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(payload)
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (b) { return { status: res.status, body: b }; });
      }).then(function (r) {
        submit.disabled = false;
        submit.textContent = lbl;
        if (r.status >= 200 && r.status < 300) {
          var ref = r.body && r.body.id ? ' ' + (isAr ? 'رقم الطلب: ' : 'Request number: ') + r.body.id : '';
          var booked = r.body && r.body.status === 'booked';
          result.className = 'result ok';
          result.textContent = booked
            ? (isAr
              ? 'تم تأكيد حجز موعدك مع ' + (r.body.doctor || doctorName(doc)) + ' يوم ' + (r.body.date || '') + ' الساعة ' + (r.body.time || '') + '.'
              : 'Your appointment is booked with ' + (r.body.doctor || doctorName(doc)) + ' on ' + (r.body.date || '') + ' at ' + (r.body.time || '') + '.')
            : ((isAr
              ? 'تم إرسال طلبك لهذا اليوم. سيتواصل معك فريق الاستقبال لتأكيد الوقت.'
              : 'Your request for that day has been sent. Our reception team will call you to confirm the time.') + ref);
          form.querySelectorAll('input, select, button').forEach(function (f) { if (f !== submit) f.disabled = true; });
          submit.disabled = true;
        } else {
          result.className = 'result err';
          result.textContent = isAr
            ? 'تعذّر إرسال الطلب. اتصل بنا على 01113201204.'
            : 'We could not send the request. Call us on 01113201204.';
        }
      }).catch(function () {
        submit.disabled = false;
        submit.textContent = lbl;
        result.className = 'result err';
        result.textContent = isAr
          ? 'تعذّر إرسال الطلب. اتصل بنا على 01113201204.'
          : 'We could not send the request. Call us on 01113201204.';
      });
    });

    body.appendChild(form);
    card.appendChild(body);
    overlay.appendChild(card);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) closeBooking(); });
    document.body.appendChild(overlay);
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onEscKey);
    modal = overlay;
    closeBtn.focus();
  }

})();

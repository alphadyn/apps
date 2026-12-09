(() => {
  const $ = (id) => document.getElementById(id);
  const ui = {
    search: $('search'), category: $('category'), list: $('story-list'), count: $('story-count'),
    listCount: $('list-count'), listLabel: $('list-label'), mapCount: $('map-count'),
    locationCount: $('location-count'), time: $('snapshot-time'), error: $('map-error'),
    refresh: $('refresh'), download: $('download'), detail: $('detail'),
    detailLocation: $('detail-location'), detailTitle: $('detail-title'),
    detailSection: $('detail-section'), detailRelated: $('detail-related'), detailLink: $('detail-link')
  };
  const local = document.body.dataset.source === 'local';
  let stories = [];
  let snapshot = null;
  let currentView = 'map';
  const viewFilters = {
    map: { search: '', category: 'all', location: 'all' },
    topics: { search: '', category: 'all', location: 'all' }
  };
  let selected = null;
  let timer;
  let map;
  let markers;
  const placeMarkers = new Map();
  let mapProblem = '';
  let feedProblem = '';
  let worldZoom = null;
  const mapArea = document.querySelector('.map-area');
  let activeTopic = null;
  let removedTopics = [];
  let rankedTopics = [];
  let showRemovedTopics = false;
  let topicsBusy = !local;
  const removedStorageKey = 'signal.removedTrends';
  const topicsError = $('topics-error');

  function showTopicsError(message) {
    topicsError.textContent = message;
    topicsError.hidden = !message;
  }

  function cacheRemovedTopics() {
    try {
      localStorage.setItem(removedStorageKey, JSON.stringify(removedTopics));
      return true;
    } catch (error) {
      showTopicsError(`Could not save the browser's topic cache: ${error.message}`);
      return false;
    }
  }

  function topicsHeaders() {
    return {
      apikey: window.SIGNAL_SUPABASE.anonKey,
      Authorization: `Bearer ${window.SIGNAL_SUPABASE.anonKey}`,
      'Content-Type': 'application/json'
    };
  }

  function refreshRanking() {
    rankedTopics = SignalTrends.compute(stories, removedTopics);
    renderTopics();
  }

  function renderTopics() {
    $('topics-summary').textContent = activeTopic ? '(1)' : '';
    $('ranked-tab').setAttribute('aria-pressed', String(!showRemovedTopics));
    $('removed-tab').setAttribute('aria-pressed', String(showRemovedTopics));
    $('removed-search-label').hidden = !showRemovedTopics;
    const list = $('topics-list');
    list.replaceChildren();
    const query = $('removed-search').value.trim().toLowerCase();
    const items = showRemovedTopics
      ? removedTopics.filter((term) => term.toLowerCase().includes(query)).sort((a, b) => a.localeCompare(b))
      : rankedTopics;
    $('topics-hint').textContent = showRemovedTopics
      ? `${items.length} removed ${items.length === 1 ? 'topic' : 'topics'}. Restore a topic to make it eligible again.`
      : !stories.length ? 'Load a capture to see trending topics.'
        : !items.length ? 'No recurring names or phrases found in this capture.'
          : activeTopic ? 'One topic filters this briefing. Select it again to clear.'
            : local ? 'Select a topic to filter this briefing.'
              : 'Select a topic to filter, or remove it from the ranking.';
    items.forEach((item, index) => {
      const term = showRemovedTopics ? item : item.term;
      const row = document.createElement('li');
      row.className = 'topic-row';
      if (!showRemovedTopics) {
        const rank = document.createElement('span');
        rank.className = 'topic-rank';
        rank.textContent = String(index + 1).padStart(2, '0');
        const select = document.createElement('button');
        select.type = 'button';
        select.className = 'topic-select';
        select.textContent = term;
        select.setAttribute('aria-pressed', String(activeTopic === term));
        select.addEventListener('click', () => {
          activeTopic = activeTopic === term ? null : term;
          renderTopics();
          [...list.querySelectorAll('.topic-select')].find((button) => button.textContent === term)?.focus();
          render();
        });
        const count = document.createElement('span');
        count.className = 'topic-count';
        count.textContent = `${item.count} headlines`;
        row.append(rank, select, count);
      } else {
        const label = document.createElement('span');
        label.className = 'topic-name';
        label.textContent = term;
        row.append(label);
      }
      if (!local) {
        const change = document.createElement('button');
        change.type = 'button';
        change.className = 'topic-change';
        change.textContent = showRemovedTopics ? '+' : '×';
        change.setAttribute('aria-label', `${showRemovedTopics ? 'Restore' : 'Remove'} ${term} ${showRemovedTopics ? 'to' : 'from'} trending`);
        change.disabled = topicsBusy;
        change.addEventListener('click', () => {
          const remove = !showRemovedTopics;
          void changeRemovedTopic(term, remove);
          $(remove ? 'ranked-tab' : 'removed-tab').focus();
        });
        row.append(change);
      }
      list.append(row);
    });
  }

  async function loadRemovedTopics() {
    try {
      const stored = JSON.parse(localStorage.getItem(removedStorageKey));
      if (Array.isArray(stored)) removedTopics = stored.filter((term) => typeof term === 'string');
    } catch (error) {
      showTopicsError(`Could not load the browser's topic cache: ${error.message}`);
    }
    refreshRanking();
    try {
      if (!window.SIGNAL_SUPABASE?.url || !window.SIGNAL_SUPABASE?.anonKey) {
        throw new Error('Shared topic preferences are not configured');
      }
      const response = await fetch(`${window.SIGNAL_SUPABASE.url}/rest/v1/signal_removed_trends?select=term&order=term.asc`, { headers: topicsHeaders() });
      if (!response.ok) throw new Error(`Shared list returned ${response.status}`);
      const rows = await response.json();
      if (!Array.isArray(rows) || rows.some((row) => typeof row?.term !== 'string')) {
        throw new Error('Shared list is invalid');
      }
      removedTopics = [...new Set(rows.map((row) => row.term))];
      if (activeTopic && removedTopics.some((item) => item.toLowerCase() === activeTopic.toLowerCase())) activeTopic = null;
      render();
      if (cacheRemovedTopics()) showTopicsError('');
    } catch (error) {
      showTopicsError(`Could not load shared removed topics: ${error.message}. Showing the browser's saved copy.`);
    } finally {
      topicsBusy = false;
      refreshRanking();
    }
  }

  async function changeRemovedTopic(term, remove) {
    topicsBusy = true;
    removedTopics = remove
      ? [...removedTopics.filter((item) => item.toLowerCase() !== term.toLowerCase()), term]
      : removedTopics.filter((item) => item.toLowerCase() !== term.toLowerCase());
    if (remove && activeTopic === term) activeTopic = null;
    const cached = cacheRemovedTopics();
    refreshRanking();
    render();
    try {
      if (!window.SIGNAL_SUPABASE?.url || !window.SIGNAL_SUPABASE?.anonKey) {
        throw new Error('Shared topic preferences are not configured');
      }
      const url = `${window.SIGNAL_SUPABASE.url}/rest/v1/signal_removed_trends${remove ? '' : `?term=eq.${encodeURIComponent(term)}`}`;
      const response = await fetch(url, {
        method: remove ? 'POST' : 'DELETE',
        headers: { ...topicsHeaders(), ...(remove ? { Prefer: 'resolution=ignore-duplicates,return=minimal' } : {}) },
        ...(remove ? { body: JSON.stringify({ term }) } : {})
      });
      if (!response.ok) throw new Error(`Shared list returned ${response.status}`);
      if (cached) showTopicsError('');
    } catch (error) {
      showTopicsError(`Could not save shared removed topics: ${error.message}. ${cached ? 'This change is only saved in this browser.' : 'This change is not saved.'}`);
    } finally {
      topicsBusy = false;
      refreshRanking();
    }
  }

  function showProblems() {
    const message = [mapProblem, feedProblem].filter(Boolean).join(' ');
    ui.error.textContent = message;
    ui.error.hidden = !message;
  }

  function updateZoomState() {
    if (!map || worldZoom === null) return;
    mapArea.classList.toggle('map-zoomed', map.getZoom() > worldZoom);
  }

  function resetWorldView() {
    worldZoom = null;
    mapArea.classList.remove('map-zoomed');
    map.fitBounds([[-60, -170], [80, 170]], { padding: [12, 12], animate: false });
    worldZoom = map.getZoom();
    mapArea.classList.remove('map-zoomed');
  }

  if (typeof L === 'undefined') {
    mapProblem = 'The map could not load. Check your connection; headlines remain available in the briefing.';
    showProblems();
  } else {
    map = L.map('map', { zoomControl: false, minZoom: 1, maxZoom: 12, worldCopyJump: true });
    resetWorldView();
    const zoomControl = L.control.zoom({ position: 'bottomright' }).addTo(map);
    zoomControl.getContainer().querySelectorAll('a').forEach((button) => {
      button.setAttribute('data-scaled-control', '');
    });
    const resetButton = document.createElement('button');
    resetButton.id = 'map-reset';
    resetButton.type = 'button';
    resetButton.className = 'map-reset';
    resetButton.setAttribute('data-scaled-control', '');
    resetButton.setAttribute('aria-label', 'Reset world view');
    resetButton.title = 'Reset world view';
    resetButton.textContent = '⌖';
    L.DomEvent.disableClickPropagation(resetButton);
    resetButton.addEventListener('click', resetWorldView);
    zoomControl.getContainer().append(resetButton);
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19
    }).addTo(map);
    tiles.on('tileerror', () => {
      mapProblem = 'Some map tiles could not load. Check your connection and refresh to try again.';
      showProblems();
    });
    markers = L.layerGroup().addTo(map);
    map.on('zoom', updateZoomState);
    map.on('zoomend', updateZoomState);
    map.on('moveend', () => {
      if (currentView === 'map' && viewFilters.map.location === 'mapped') renderList();
    });
  }

  function matchingStories(view = currentView) {
    const { search, category, location } = viewFilters[view];
    const query = search.trim().toLocaleLowerCase();
    return stories.filter((story) => {
      const locationMatch = view !== 'map' || location === 'all' || (location === 'mapped' ? story.locations.length : !story.locations.length);
      const categoryMatch = category === 'all' || story.section === category;
      const text = `${story.header_title} ${story.section || ''} ${view === 'map' ? story.locations.map((place) => place.name).join(' ') : ''}`.toLocaleLowerCase();
      return locationMatch && categoryMatch && (!query || text.includes(query))
        && (view !== 'topics' || !activeTopic || SignalTrends.matches(story, activeTopic));
    });
  }

  function locationInView(place) {
    if (!map) return true;
    return map.getBounds().contains([place.lat, place.lng]);
  }

  function visibleStories() {
    const matching = matchingStories();
    return currentView === 'map' && viewFilters.map.location === 'mapped'
      ? matching.filter((story) => story.locations.some(locationInView))
      : matching;
  }

  function updateMarkerHighlights() {
    const selectedPlaces = new Set(currentView === 'map' && selected
      ? selected.locations.map((place) => place.name) : []);
    placeMarkers.forEach((marker, name) => {
      const highlighted = selectedPlaces.has(name);
      marker.getElement().classList.toggle('selected', highlighted);
      marker.setZIndexOffset(highlighted ? 1000 : 0);
    });
  }

  function clearSelection() {
    selected = null;
    ui.detail.hidden = true;
    updateMarkerHighlights();
    renderList();
  }

  function selectStory(story, place, moveMap = false) {
    if (map) map.closePopup();
    selected = story;
    ui.detailLocation.textContent = currentView === 'topics' ? 'STORY DETAILS'
      : place ? `${place.name} · APPROXIMATE LOCATION` : 'LOCATION NOT IDENTIFIED';
    ui.detailTitle.textContent = story.header_title;
    ui.detailSection.textContent = story.section ? `${story.section} · Google News` : 'Google News';
    ui.detailLink.href = story.header_url;
    ui.detailLink.target = '_blank';
    ui.detailLink.rel = 'noopener noreferrer';
    ui.detailRelated.replaceChildren();
    if (story.subtitles && story.subtitles.length) {
      const heading = document.createElement('strong');
      heading.textContent = 'Related reads';
      ui.detailRelated.append(heading);
      story.subtitles.forEach((related) => {
        const link = document.createElement('a');
        link.href = related.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = related.title;
        ui.detailRelated.append(link);
      });
    }
    ui.detail.hidden = false;
    updateMarkerHighlights();
    if (moveMap && currentView === 'map' && map) {
      if (place) map.setView([place.lat, place.lng], Math.max(map.getZoom(), 4));
      else if (!story.locations.length) map.fitBounds([[24.4, -125], [49.4, -66.9]], { padding: [12, 12] });
    }
    renderList();
  }

  function renderList() {
    const visible = visibleStories();
    const filter = viewFilters[currentView].location;
    ui.listCount.textContent = `${visible.length} ${visible.length === 1 ? 'STORY' : 'STORIES'}`;
    ui.listLabel.textContent = filter === 'unmapped' ? 'WITHOUT A CLEAR LOCATION'
      : filter === 'mapped' && map && currentView === 'map' ? 'STORIES IN THIS MAP VIEW' : 'LATEST STORIES';
    if (!visible.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = !stories.length ? 'Your headlines will appear here when the briefing is ready.'
        : filter === 'mapped' && map && currentView === 'map' ? 'No matching stories in this map view. Pan, zoom out, or change your filters.'
          : 'No stories match these filters. Try another search or topic.';
      ui.list.replaceChildren(empty);
      return;
    }
    const fragment = document.createDocumentFragment();
    visible.forEach((story, index) => {
      const row = document.createElement('div');
      row.className = `story${selected === story ? ' selected' : ''}`;
      const headline = currentView === 'topics' ? document.createElement('a') : document.createElement('button');
      headline.className = 'story-headline';
      if (currentView === 'topics') {
        headline.href = story.header_url;
        headline.target = '_blank';
        headline.rel = 'noopener noreferrer';
      } else {
        headline.type = 'button';
        headline.addEventListener('click', () => {
          const place = filter === 'mapped' ? story.locations.find(locationInView) : story.locations[0];
          selectStory(story, place, true);
        });
      }
      const number = document.createElement('span');
      number.className = 'story-number';
      number.textContent = String(index + 1).padStart(2, '0');
      const content = document.createElement('span');
      content.className = 'story-content';
      const meta = document.createElement('span');
      meta.className = 'story-meta';
      meta.textContent = currentView === 'topics' ? story.section || 'NEWS'
        : `${story.section || 'NEWS'}  /  ${story.locations.length ? story.locations.map((place) => place.name).join(', ') : 'UNMAPPED'}`;
      const title = document.createElement('span');
      title.className = 'story-title';
      title.textContent = story.header_title;
      const arrow = document.createElement(currentView === 'topics' ? 'span' : 'a');
      arrow.className = 'story-arrow';
      arrow.textContent = '↗';
      if (currentView === 'topics') {
        arrow.setAttribute('aria-hidden', 'true');
      } else {
        arrow.href = story.header_url;
        arrow.target = '_blank';
        arrow.rel = 'noopener noreferrer';
        arrow.setAttribute('aria-label', `Open ${story.header_title} in a new tab`);
      }
      content.append(meta, title);
      headline.append(number, content);
      if (currentView === 'topics') headline.append(arrow);
      row.append(headline);
      if (currentView !== 'topics') row.append(arrow);
      fragment.append(row);
    });
    ui.list.replaceChildren(fragment);
  }

  function renderMap() {
    const visible = matchingStories('map');
    const groups = new Map();
    visible.forEach((story) => story.locations.forEach((place) => {
      if (!groups.has(place.name)) groups.set(place.name, { place, stories: [] });
      groups.get(place.name).stories.push(story);
    }));
    const mapped = visible.filter((story) => story.locations.length).length;
    ui.mapCount.textContent = `${mapped} MAPPED ${mapped === 1 ? 'STORY' : 'STORIES'}`;
    ui.locationCount.textContent = `${groups.size} ${groups.size === 1 ? 'LOCATION' : 'LOCATIONS'}`;
    if (!markers) return;
    map.closePopup();
    markers.clearLayers();
    placeMarkers.clear();
    groups.forEach(({ place, stories: items }) => {
      const icon = L.divIcon({
        className: 'news-marker',
        html: `<span class="marker-pulse"><span class="marker-core">${items.length}</span></span>`,
        iconSize: [36, 36], iconAnchor: [18, 18]
      });
      const marker = L.marker([place.lat, place.lng], {
        icon, title: `${place.name}: ${items.length} ${items.length === 1 ? 'story' : 'stories'}`,
        alt: `${place.name}: ${items.length} ${items.length === 1 ? 'story' : 'stories'}`
      });
      marker.on('popupopen', clearSelection);
      const popup = document.createElement('div');
      popup.className = 'marker-popup';
      const label = document.createElement('strong');
      label.textContent = `${place.name} · ${items.length} ${items.length === 1 ? 'story' : 'stories'}`;
      popup.append(label);
      items.forEach((story) => {
        const link = document.createElement('a');
        link.className = 'marker-story-link';
        link.href = story.header_url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = story.header_title;
        popup.append(link);
      });
      marker.bindPopup(popup, { maxHeight: 240, minWidth: 240 });
      marker.addTo(markers);
      marker.getElement().setAttribute('aria-label', `${place.name}: ${items.length} ${items.length === 1 ? 'story' : 'stories'}. Show ${items.length === 1 ? 'headline' : 'headlines'}`);
      marker.getElement().setAttribute('data-scaled-control', '');
      placeMarkers.set(place.name, marker);
    });
    updateMarkerHighlights();
  }

  function render() {
    if (selected && !matchingStories().includes(selected)) {
      selected = null;
      ui.detail.hidden = true;
    }
    renderList();
    if (currentView === 'map') renderMap();
  }

  function setStories(data, timestamp) {
    if (!Array.isArray(data)) throw new Error('The news feed returned an invalid story list.');
    stories = data.map((story) => {
      if (!story || typeof story.header_title !== 'string' || !story.header_title.trim()
          || typeof story.header_url !== 'string' || !/^https?:\/\//i.test(story.header_url)
          || !Array.isArray(story.subtitles)
          || !story.subtitles.every((item) => item && typeof item.title === 'string'
            && typeof item.url === 'string' && /^https?:\/\//i.test(item.url))) {
        throw new Error('The news feed contains an invalid story.');
      }
      return { ...story, locations: SignalLocations.locationsForHeadline(story.header_title) };
    });
    selected = null;
    ui.detail.hidden = true;
    const categories = [...new Set(stories.map((story) => story.section).filter((value) => typeof value === 'string' && value))].sort();
    ui.category.replaceChildren(new Option(categories.length ? 'All topics' : 'Topics unavailable', 'all'), ...categories.map((category) => new Option(category === 'Business' ? 'Business / Finance' : category, category)));
    ui.category.disabled = !categories.length;
    for (const state of Object.values(viewFilters)) {
      if (!categories.includes(state.category)) state.category = 'all';
    }
    ui.category.value = viewFilters[currentView].category;
    ui.count.textContent = `${stories.length} ${stories.length === 1 ? 'STORY' : 'STORIES'}`;
    ui.time.textContent = timestamp && Number.isFinite(Date.parse(timestamp))
      ? `Updated ${new Date(timestamp).toLocaleString()}`
      : stories.length ? 'Capture complete' : 'Ready to capture';
    ui.download.disabled = !stories.length;
    refreshRanking();
    render();
  }

  async function loadSnapshot(refresh = false) {
    ui.refresh.disabled = true;
    ui.time.textContent = refresh ? 'Refreshing headlines…' : 'Loading headlines…';
    try {
      const isLocalServer = ['127.0.0.1', 'localhost'].includes(window.location.hostname);
      if (refresh && isLocalServer) {
        const refreshResponse = await fetch('/api/refresh', { method: 'POST', cache: 'no-store' });
        if (refreshResponse.status !== 202 && refreshResponse.status !== 409) {
          const payload = await refreshResponse.json().catch(() => ({}));
          throw new Error(payload.error || `Refresh request failed (${refreshResponse.status}).`);
        }
        for (let attempt = 0; attempt < 90; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          const statusResponse = await fetch('/api/refresh/status', { cache: 'no-store' });
          if (!statusResponse.ok) throw new Error(`Refresh status request failed (${statusResponse.status}).`);
          const status = await statusResponse.json();
          ui.time.textContent = status.message || 'Refreshing headlines…';
          if (status.status === 'complete') break;
          if (status.status === 'error') throw new Error(status.message || 'The headlines could not be refreshed.');
          if (attempt === 89) throw new Error('The headlines refresh timed out.');
        }
      }
      const response = await fetch(`./news.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`News snapshot request failed (${response.status}).`);
      const data = await response.json();
      if (!data || !Array.isArray(data.news) || !data.news.length || !Array.isArray(data.failed_feeds)
          || !Array.isArray(data.source_feeds) || !Number.isFinite(Date.parse(data.captured_at_utc))) {
        throw new Error('The news snapshot is invalid or contains no headlines.');
      }
      setStories(data.news, data.captured_at_utc);
      snapshot = data;
      feedProblem = data.failed_feeds.length
        ? `Some news sections were unavailable: ${data.failed_feeds.map((feed) => `${feed.section}: ${feed.error}`).join('; ')}.`
        : '';
    } catch (error) {
      feedProblem = `Could not load headlines: ${error.message}`;
      ui.time.textContent = stories.length ? 'Showing previous headlines' : 'Headlines unavailable';
    } finally {
      ui.refresh.disabled = false;
      showProblems();
    }
  }

  async function pollLocal() {
    try {
      const response = await fetch('/api/status', { cache: 'no-store' });
      if (!response.ok) throw new Error(`Status request failed (${response.status}).`);
      const data = await response.json();
      ui.refresh.disabled = data.status === 'running';
      if (data.status === 'running') {
        ui.time.textContent = 'Capturing headlines…';
        timer = setTimeout(pollLocal, 1800);
      } else if (data.status === 'error') {
        feedProblem = data.error || 'The capture could not be completed.';
        ui.time.textContent = 'Capture failed';
      } else {
        setStories(data.news, data.captured_at_utc);
        feedProblem = '';
      }
    } catch (error) {
      feedProblem = `Could not check capture status: ${error.message}`;
      ui.refresh.disabled = false;
    }
    showProblems();
  }

  ui.refresh.addEventListener('click', async () => {
    if (!local) return loadSnapshot(true);
    clearTimeout(timer);
    ui.refresh.disabled = true;
    try {
      const response = await fetch('/api/capture', { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Capture request failed (${response.status}).`);
      feedProblem = '';
      showProblems();
      ui.time.textContent = 'Capturing headlines…';
      timer = setTimeout(pollLocal, 700);
    } catch (error) {
      feedProblem = `Could not start capture: ${error.message}`;
      ui.refresh.disabled = false;
      showProblems();
    }
  });
  ui.download.addEventListener('click', () => {
    if (local) {
      window.location.href = '/api/download';
      return;
    }
    if (!snapshot) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'google_news_capture.json';
    link.click();
    URL.revokeObjectURL(url);
  });
  ui.search.addEventListener('input', () => {
    viewFilters[currentView].search = ui.search.value;
    render();
  });
  ui.category.addEventListener('change', () => {
    viewFilters[currentView].category = ui.category.value;
    render();
  });
  function setView(view) {
    const mapView = view === 'map';
    currentView = view;
    $('map-panel').hidden = !mapView;
    $('topics-panel').hidden = mapView;
    document.querySelector('.filters').hidden = !mapView;
    ui.search.placeholder = mapView ? 'Search headlines or places' : 'Search headlines';
    ui.search.setAttribute('aria-label', mapView ? 'Search headlines or places' : 'Search headlines');
    selected = null;
    ui.detail.hidden = true;
    ui.search.value = viewFilters[view].search;
    ui.category.value = viewFilters[view].category;
    document.querySelectorAll('.filter').forEach((item) => {
      const selectedFilter = item.dataset.filter === viewFilters[view].location;
      item.classList.toggle('active', selectedFilter);
      item.setAttribute('aria-pressed', String(selectedFilter));
    });
    for (const [tab, selected] of [[$('map-tab'), mapView], [$('topics-tab'), !mapView]]) {
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
    if (mapView && map) map.invalidateSize();
    render();
  }
  $('map-tab').addEventListener('click', () => setView('map'));
  $('topics-tab').addEventListener('click', () => setView('topics'));
  document.querySelector('.view-tabs').addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const mapView = event.key === 'Home' || (event.key !== 'End' && $('topics-tab').getAttribute('aria-selected') === 'true');
    setView(mapView ? 'map' : 'topics');
    $(mapView ? 'map-tab' : 'topics-tab').focus();
  });
  $('ranked-tab').addEventListener('click', () => {
    showRemovedTopics = false;
    renderTopics();
  });
  $('removed-tab').addEventListener('click', () => {
    showRemovedTopics = true;
    $('removed-search').value = '';
    renderTopics();
    $('removed-search').focus();
  });
  $('removed-search').addEventListener('input', renderTopics);
  document.querySelectorAll('.filter').forEach((button) => button.addEventListener('click', () => {
    viewFilters[currentView].location = button.dataset.filter;
    document.querySelectorAll('.filter').forEach((item) => {
      item.classList.toggle('active', item === button);
      item.setAttribute('aria-pressed', String(item === button));
    });
    render();
  }));
  $('detail-close').addEventListener('click', () => {
    clearSelection();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
      event.preventDefault();
      ui.search.focus();
    }
  });
  render();
  if (!local) void loadRemovedTopics();
  else renderTopics();
  if (local) pollLocal(); else loadSnapshot();
})();

(() => {
  const tab = 'ares-zores';
  const view = $('territoryView');
  const zoneSelect = $('territoryZone');
  const areaSelect = $('territoryArea');
  const find = $('btnTerritoryFind');
  const summary = $('territoryInfo');
  const status = $('territoryStatus');
  const colors = [
    '#6a366c', '#1d6c8d', '#466f36', '#a14c25', '#6a53a3',
    '#14736a', '#9b3c59', '#646c1b', '#3d6f50', '#926019',
    '#4061a2', '#805528', '#88447d', '#326e77', '#a14536'
  ];
  const pane = map.createPane('areZorePane');
  pane.style.zIndex = 425;
  const group = L.featureGroup();
  let active = false;
  let data, loading, sections, zones, areas;
  let selectedBounds;

  const feature = geometry => ({type:'Feature', properties:{}, geometry});
  const color = zone => colors[Number(zone.slice(-2)) - 1];
  const line = (text, root) => {
    const p = document.createElement('p');
    p.textContent = text;
    root.appendChild(p);
  };
  const context = (title, lines, root) => {
    const heading = document.createElement('strong');
    heading.textContent = title;
    root.replaceChildren(heading);
    lines.forEach(text => line(text, root));
  };
  const areaLines = area => [
    `${area.zona} · ${area.casillas} casillas proyectadas`,
    ...area.partes.map(p => p.fraccion
      ? `Sección ${p.seccion} · Fracción ${p.fraccion} por delimitar · Cuota de ${p.casillas} casillas`
      : `Sección completa ${p.seccion} · ${p.casillas} casillas`)
  ];
  const zoneLines = zone => [
    `${zone.ares.length} ARE · ${zone.casillas} casillas proyectadas`,
    zone.ares.join(', ')
  ];

  function fillAreas(wanted = '') {
    areaSelect.replaceChildren(new Option('Todas las ARE', ''));
    for (const area of data.ares) {
      if (zoneSelect.value && zoneSelect.value !== area.zona) continue;
      areaSelect.appendChild(new Option(`${area.id} · ${area.casillas} casillas`, area.id));
    }
    areaSelect.value = Array.from(areaSelect.options).some(o => o.value === wanted) ? wanted : '';
  }

  function draw(geometry, style, label, popup, permanent = false) {
    const shape = L.geoJSON(feature(geometry), {pane:'areZorePane', style});
    if (label) {
      if (permanent) {
        shape.eachLayer(layer => layer.bindTooltip(label, {
          direction:'center', permanent:true, interactive:false, opacity:1,
          className:'territory-label territory-are-number'
        }));
      } else {
        shape.bindTooltip(label, {direction:'center', permanent:false, className:'territory-label'});
      }
    }
    if (popup) shape.bindPopup(popup, {maxWidth:290});
    return shape.addTo(group);
  }

  function popupFor(title, lines) {
    const popup = document.createElement('div');
    popup.className = 'territory-popup';
    context(title, lines, popup);
    return popup;
  }

  function drawZone(zone, highlighted) {
    const paint = color(zone.id);
    const hit = draw(zone.geometria, {
      color:paint, fillColor:paint, fillOpacity:highlighted ? .25 : .15, weight:highlighted ? 4 : 2.5
    }, zone.id, popupFor(zone.id, zoneLines(zone)));
    return hit.getBounds();
  }

  function drawArea(area, highlighted) {
    const full = area.partes.filter(p => !p.fraccion);
    if (!full.length) return;
    const paint = color(area.zona);
    const shape = area.geometria || sections.get(full[0].seccion);
    draw(shape, {
      color:paint, fillColor:paint, fillOpacity:highlighted ? .32 : .10, weight:highlighted ? 4 : 1.7
    }, area.id.replace('ARE-', ''), popupFor(area.id, areaLines(area)), true);
  }

  function drawShared(section, parts, selected, visibleAreaIds, showAreas) {
    const popup = popupFor(`Sección ${section} compartida`, [
      'El contorno corresponde a la sección completa. La VRFE debe delimitar las fracciones por manzana o localidad.'
    ]);
    for (const part of parts) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `${part.area} · Fracción ${part.fraccion} · Cuota de ${part.casillas}`;
      button.addEventListener('click', () => {
        view.value = 'ares';
        zoneSelect.value = part.zona;
        fillAreas(part.area);
        refresh(true);
      });
      popup.appendChild(button);
    }
    const numbers = parts.filter(p => visibleAreaIds.has(p.area))
      .map(p => p.area.replace('ARE-', '')).join(' / ');
    draw(sections.get(section), {
      color:'#743167', dashArray:'7 5', fillColor:'#a46091',
      fillOpacity:selected ? .21 : .07, weight:selected ? 3.5 : 2
    }, showAreas ? numbers : `${section} · Fracciones por delimitar`, popup, showAreas);
  }

  function refresh(fit = false) {
    if (!active || !data) return;
    map.closePopup();
    group.clearLayers();
    const selectedArea = areas.get(areaSelect.value);
    const selectedZone = zones.get(zoneSelect.value);
    const showAreas = view.value === 'ares';
    const visibleAreas = selectedArea ? [selectedArea] : data.ares.filter(
      a => !selectedZone || a.zona === selectedZone.id
    );
    const visibleZones = selectedZone ? [selectedZone] : data.zores;
    selectedBounds = null;

    if (showAreas) {
      visibleAreas.forEach(a => drawArea(a, Boolean(selectedArea)));
    } else {
      visibleZones.forEach(z => drawZone(z, Boolean(selectedZone)));
    }
    const visibleAreaIds = new Set(visibleAreas.map(area => area.id));
    for (const [section, parts] of Object.entries(data.compartidas)) {
      if (parts.some(p => visibleAreaIds.has(p.area))) drawShared(section, parts, Boolean(selectedArea), visibleAreaIds, showAreas);
    }

    if (selectedArea) {
      const bounds = L.latLngBounds([]);
      selectedArea.partes.forEach(p => bounds.extend(L.geoJSON(feature(sections.get(p.seccion))).getBounds()));
      selectedBounds = bounds;
      context(selectedArea.id, areaLines(selectedArea), summary);
    } else if (selectedZone) {
      selectedBounds = L.geoJSON(feature(selectedZone.geometria)).getBounds();
      context(selectedZone.id, zoneLines(selectedZone), summary);
    }
    summary.hidden = !selectedBounds;
    find.textContent = selectedBounds ? 'Localizar en el mapa' : 'Ver distrito completo';
    if (fit) {
      const bounds = selectedBounds || group.getBounds();
      if (bounds.isValid()) map.fitBounds(bounds, {padding:[30,30],maxZoom:17});
      if (isMobile()) closeSidebar();
    }
  }

  async function showTab(tabId) {
    active = tabId === tab;
    map.getContainer().classList.toggle('territory-map', active);
    if (!active) {
      map.removeLayer(group);
      return;
    }
    if (data) {
      group.addTo(map);
      refresh();
      return;
    }
    status.textContent = 'Cargando propuesta…';
    try {
      loading ||= Promise.all([getJSON('data/ares-zores.json'), cartographyReady]).then(([proposal]) => {
        if (!state.sections) throw new Error('Cartografía seccional no disponible');
        sections = new Map(state.sections.features.map(f => [
          String(f.properties.seccion).padStart(4, '0'), f.geometry
        ]));
        if (proposal.ares.some(a => a.partes.some(p => !sections.has(p.seccion)))) {
          throw new Error('La propuesta incluye secciones fuera de la cartografía');
        }
        zones = new Map(proposal.zores.map(z => [z.id,z]));
        areas = new Map(proposal.ares.map(a => [a.id,a]));
        data = proposal;
        zoneSelect.replaceChildren(new Option('Todas las ZORE', ''));
        for (const zone of proposal.zores) {
          zoneSelect.appendChild(new Option(`${zone.id} · ${zone.ares.length} ARE`, zone.id));
        }
        fillAreas();
        [view, zoneSelect, areaSelect, find].forEach(el => {el.disabled = false;});
        status.textContent = `Propuesta del ${proposal.corte} · ${areas.size} ARE · ${zones.size} ZORE`;
      });
      await loading;
      if (active) {
        group.addTo(map);
        refresh();
      }
    } catch (error) {
      loading = null;
      status.textContent = 'No se pudo cargar la propuesta. Vuelve a abrir la pestaña para reintentar.';
      console.error(error);
    }
  }

  view.addEventListener('change', () => {
    if (view.value === 'zores') areaSelect.value = '';
    refresh();
  });
  zoneSelect.addEventListener('change', () => {
    fillAreas();
    refresh();
  });
  areaSelect.addEventListener('change', () => {
    if (areaSelect.value) view.value = 'ares';
    refresh();
  });
  find.addEventListener('click', () => refresh(true));
  sidebar.addEventListener('territorial:tab', e => showTab(e.detail));
  $('fabTerritory').addEventListener('click', () => openSidebar(tab));
  if (window.location.hash === '#ares-zores') openSidebar(tab);
})();

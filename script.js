(() => {
  const canvas = document.getElementById("surface");
  const ctx = canvas.getContext("2d");
  const timeSlider = document.getElementById("time-slider");
  const timeCycleLabel = document.getElementById("time-cycle-label");
  const playButton = document.getElementById("play-button");
  const viewLabel = document.getElementById("view-label");
  const panelTitle = document.getElementById("panel-title");
  const surfaceLegend = document.getElementById("surface-legend");
  const probeForm = document.getElementById("probe-form");
  const probeQuery = document.getElementById("probe-query");
  const probeStatus = document.getElementById("probe-status");
  const probeAmplitude = document.getElementById("probe-amplitude");
  const modes = [
    { m: 1, n: 1, amplitude: 1 },
    { m: 2, n: 1, amplitude: 1 }
  ];
  const colors = ["#c4f06a", "#76d8ce"];
  const state = { time: 0, speed: 1, count: 1, view: "surface", yaw: 0.62, pitch: 0.94, probeX: 0.5, probeY: 0.5, windowDuration: 0, windowKind: "PERIOD", playing: false, lastFrame: 0, width: 0, height: 0, dpr: 1 };
  const GRID = 34;
  const NODAL_GRID = 96;

  const modeCards = [...document.querySelectorAll(".mode-card")];
  modeCards.forEach((card, index) => {
    card.querySelectorAll('select[data-param]').forEach((select) => {
      for (let value = 1; value <= 8; value++) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value;
        select.append(option);
      }
      select.value = modes[index][select.dataset.param];
      select.addEventListener("change", () => {
        modes[index][select.dataset.param] = Number(select.value);
        updateReadouts();
        draw();
      });
    });
    const slider = card.querySelector('input[data-param="amplitude"]');
    slider.addEventListener("input", () => {
      modes[index].amplitude = Number(slider.value);
      document.getElementById(`amp-value-${index}`).textContent = signed(slider.value);
      updateRange(slider);
      updateReadouts();
      draw();
    });
    updateRange(slider);
  });

  function signed(value) {
    const number = Number(value);
    return `${number >= 0 ? "+" : ""}${number.toFixed(2)}`;
  }

  function omega(mode) {
    return state.speed * Math.PI * Math.sqrt(mode.m * mode.m + mode.n * mode.n);
  }

  function modePeriod(mode) {
    return 2 * Math.PI / omega(mode);
  }

  function displacement(x, y, time) {
    let value = 0;
    for (let i = 0; i < state.count; i++) {
      const mode = modes[i];
      value += mode.amplitude * Math.sin(mode.m * Math.PI * x) * Math.sin(mode.n * Math.PI * y) * Math.cos(omega(mode) * time);
    }
    return value;
  }

  function setProbe(x, y) {
    state.probeX = Math.max(0, Math.min(1, x));
    state.probeY = Math.max(0, Math.min(1, y));
    probeQuery.value = `${state.probeX.toFixed(2)}, ${state.probeY.toFixed(2)}`;
    draw();
  }

  function updateProbeReadout() {
    const value = displacement(state.probeX, state.probeY, state.time);
    probeAmplitude.textContent = `${value >= 0 ? "+" : ""}${value.toFixed(3)}`;
  }

  function updateRange(input) {
    const fraction = (Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min));
    input.style.setProperty("--range-progress", `${fraction * 100}%`);
  }

  function greatestCommonDivisor(a, b) {
    return b === 0 ? a : greatestCommonDivisor(b, a % b);
  }

  function currentTimeWindow() {
    const activeModes = modes.slice(0, state.count).filter((mode) => Math.abs(mode.amplitude) > 1e-10);
    if (activeModes.length <= 1) {
      return { duration: modePeriod(activeModes[0] || modes[0]), kind: "PERIOD" };
    }

    const [first, second] = activeModes;
    const firstFrequencySquared = first.m * first.m + first.n * first.n;
    const secondFrequencySquared = second.m * second.m + second.n * second.n;
    const divisor = greatestCommonDivisor(firstFrequencySquared, secondFrequencySquared);
    const firstRatioRoot = Math.sqrt(firstFrequencySquared / divisor);
    const secondRatioRoot = Math.sqrt(secondFrequencySquared / divisor);
    if (Number.isInteger(firstRatioRoot) && Number.isInteger(secondRatioRoot)) {
      // These integer multipliers give the least common multiple of the two periods.
      return { duration: firstRatioRoot * modePeriod(first), kind: "COMMON PERIOD" };
    }

    return {
      duration: 2 * Math.PI / Math.abs(omega(first) - omega(second)),
      kind: "BEAT WINDOW"
    };
  }

  function updateTimeWindow() {
    const { duration, kind } = currentTimeWindow();
    state.windowDuration = duration;
    state.windowKind = kind;
    timeCycleLabel.textContent = kind;
    timeSlider.max = duration.toFixed(6);
    timeSlider.step = Math.max(duration / 1000, 0.00001).toFixed(6);
    const sliderLabel = kind === "BEAT WINDOW"
      ? "Time through one beat window"
      : kind === "COMMON PERIOD"
        ? "Time through the common period of both modes"
        : "Time through one period";
    timeSlider.setAttribute("aria-label", sliderLabel);
    if (state.time > duration) state.time %= duration;
    timeSlider.value = state.time;
    updateRange(timeSlider);
    document.getElementById("time-readout").textContent = `${state.time.toFixed(3)} / ${duration.toFixed(3)} s`;
  }

  function updateReadouts() {
    modes.forEach((mode, index) => {
      const angularFrequency = omega(mode);
      document.getElementById(`mode-frequency-${index}`).textContent =
        `${angularFrequency.toFixed(2)} rad/s`;
      document.getElementById(`mode-period-${index}`).textContent =
        `${modePeriod(mode).toFixed(3)} s`;
    });
    const beatReadout = document.getElementById("beat-readout");
    const beatNode = document.getElementById("beat-period");
    const beatNote = document.getElementById("beat-note");
    beatReadout.hidden = state.count !== 2;
    if (state.count === 2) {
      const a = omega(modes[0]);
      const b = omega(modes[1]);
      const difference = Math.abs(a - b);
      if (difference < 1e-8) {
        beatNode.textContent = "No beats";
        beatNote.textContent = "the two frequencies are identical";
      } else {
        beatNode.textContent = `${(2 * Math.PI / difference).toFixed(2)} s`;
        beatNote.textContent = currentTimeWindow().kind === "COMMON PERIOD"
          ? "the combined pattern repeats after both modal periods"
          : "Tbeat = 2π / |ω₁ − ω₂|";
      }
      document.getElementById("formula-main").innerHTML =
        `<span class="lime">u</span>(x,y,t) = A₁ sin(m₁πx) sin(n₁πy) cos(ω₁t)<br>　+ <span class="cyan">A₂</span> sin(m₂πx) sin(n₂πy) cos(ω₂t)`;
    } else {
      beatNode.textContent = "—";
      beatNote.textContent = "requires two distinct frequencies";
      document.getElementById("formula-main").innerHTML =
        `<span class="lime">u</span>(x,y,t) = A₁ sin(m₁πx) sin(n₁πy) cos(ω₁t)`;
    }
    updateTimeWindow();
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (rect.width === 0 || rect.height === 0) return;
    state.width = rect.width;
    state.height = rect.height;
    state.dpr = dpr;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function project(x, y, z) {
    if (state.view === "top") {
      const size = Math.min(state.width * 0.72, state.height * 0.78);
      return {
        x: state.width / 2 + (x - 0.5) * size,
        y: state.height / 2 - (y - 0.5) * size,
        depth: z
      };
    }
    const projectedX = y;
    const projectedY = x;
    const cosY = Math.cos(state.yaw), sinY = Math.sin(state.yaw);
    const cosP = Math.cos(state.pitch), sinP = Math.sin(state.pitch);
    const px = (projectedX - 0.5) * 2;
    const py = (projectedY - 0.5) * 2;
    const rx = px * cosY - py * sinY;
    const ry = px * sinY + py * cosY;
    const raised = z * 0.82;
    const vertical = ry * sinP - raised * cosP;
    const depth = ry * cosP + raised * sinP;
    const scale = Math.min(state.width * 0.32, state.height * 0.3);
    return {
      x: state.width / 2 + rx * scale,
      y: state.height * 0.52 + vertical * scale,
      depth
    };
  }

  function colorFor(value, alpha = 1) {
    const positive = value >= 0;
    const strength = Math.min(1, Math.pow(Math.abs(value), 0.72));
    const cold = [88, 151, 208];
    const neutral = [31, 40, 39];
    const warm = [218, 150, 103];
    const start = positive ? neutral : neutral;
    const end = positive ? warm : cold;
    const mix = (a, b) => Math.round(a + (b - a) * strength);
    return `rgba(${mix(start[0], end[0])},${mix(start[1], end[1])},${mix(start[2], end[2])},${alpha})`;
  }

  function getNodalSegments() {
    const sameMode = state.count === 1 ||
      (modes[0].m === modes[1].m && modes[0].n === modes[1].n);
    if (sameMode) {
      const mode = modes[0];
      const amplitude = modes.slice(0, state.count).reduce((sum, item) => sum + item.amplitude, 0);
      if (Math.abs(amplitude * Math.cos(omega(mode) * state.time)) < 1e-8) return [];
      const exactSegments = [];
      for (let k = 1; k < mode.m; k++) {
        const x = k / mode.m;
        exactSegments.push([{ x, y: 0 }, { x, y: 1 }]);
      }
      for (let k = 1; k < mode.n; k++) {
        const y = k / mode.n;
        exactSegments.push([{ x: 0, y }, { x: 1, y }]);
      }
      return exactSegments;
    }

    const first = modes[0], second = modes[1];
    const firstCoefficient = first.amplitude * Math.cos(omega(first) * state.time);
    const secondCoefficient = second.amplitude * Math.cos(omega(second) * state.time);
    if (Math.hypot(firstCoefficient, secondCoefficient) < 1e-8) return [];

    function rootsInUnitInterval(fn) {
      const roots = [];
      const addRoot = (root) => {
        if (root <= 1e-7 || root >= 1 - 1e-7 || roots.some((other) => Math.abs(root - other) < 1e-5)) return;
        roots.push(root);
      };
      const samples = 512;
      let left = 0, leftValue = fn(left);
      for (let i = 1; i <= samples; i++) {
        const right = i / samples, rightValue = fn(right);
        if (Math.abs(rightValue) < 1e-10) addRoot(right);
        if (leftValue * rightValue < 0) {
          let low = left, high = right, lowValue = leftValue;
          for (let iteration = 0; iteration < 40; iteration++) {
            const middle = (low + high) / 2, middleValue = fn(middle);
            if (lowValue * middleValue <= 0) high = middle;
            else { low = middle; lowValue = middleValue; }
          }
          addRoot((low + high) / 2);
        }
        left = right;
        leftValue = rightValue;
      }
      return roots.sort((a, b) => a - b);
    }

    if (first.n === second.n) {
      const exactSegments = [];
      for (let k = 1; k < first.n; k++) {
        const y = k / first.n;
        exactSegments.push([{ x: 0, y }, { x: 1, y }]);
      }
      const roots = rootsInUnitInterval((x) =>
        firstCoefficient * Math.sin(first.m * Math.PI * x) +
        secondCoefficient * Math.sin(second.m * Math.PI * x)
      );
      roots.forEach((x) => exactSegments.push([{ x, y: 0 }, { x, y: 1 }]));
      return exactSegments;
    }

    if (first.m === second.m) {
      const exactSegments = [];
      for (let k = 1; k < first.m; k++) {
        const x = k / first.m;
        exactSegments.push([{ x, y: 0 }, { x, y: 1 }]);
      }
      const roots = rootsInUnitInterval((y) =>
        firstCoefficient * Math.sin(first.n * Math.PI * y) +
        secondCoefficient * Math.sin(second.n * Math.PI * y)
      );
      roots.forEach((y) => exactSegments.push([{ x: 0, y }, { x: 1, y }]));
      return exactSegments;
    }

    // Exclude the fixed-edge zeros so mixed-mode contours do not kink along the boundary.
    const margin = 1 / (NODAL_GRID + 2);
    const coordinates = Array.from(
      { length: NODAL_GRID + 1 },
      (_, index) => margin + index * (1 - 2 * margin) / NODAL_GRID
    );
    const values = [];
    let maxMagnitude = 0;
    for (let j = 0; j <= NODAL_GRID; j++) {
      const row = [];
      for (let i = 0; i <= NODAL_GRID; i++) {
        const rawValue = displacement(coordinates[i], coordinates[j], state.time);
        const value = Math.abs(rawValue) < 1e-10 ? 0 : rawValue;
        row.push(value);
        maxMagnitude = Math.max(maxMagnitude, Math.abs(value));
      }
      values.push(row);
    }
    if (maxMagnitude < 1e-7) return [];

    const segments = [];
    const edges = [[0, 1], [1, 2], [2, 3], [3, 0]];
    for (let j = 0; j < NODAL_GRID; j++) {
      for (let i = 0; i < NODAL_GRID; i++) {
        const corners = [
          { x: coordinates[i], y: coordinates[j], value: values[j][i] },
          { x: coordinates[i + 1], y: coordinates[j], value: values[j][i + 1] },
          { x: coordinates[i + 1], y: coordinates[j + 1], value: values[j + 1][i + 1] },
          { x: coordinates[i], y: coordinates[j + 1], value: values[j + 1][i] }
        ];
        const intersections = [];
        edges.forEach(([aIndex, bIndex]) => {
          const a = corners[aIndex], b = corners[bIndex];
          if ((a.value < 0) === (b.value < 0)) return;
          const fraction = a.value / (a.value - b.value);
          const point = {
            x: a.x + (b.x - a.x) * fraction,
            y: a.y + (b.y - a.y) * fraction
          };
          if (!intersections.some((other) => Math.hypot(point.x - other.x, point.y - other.y) < 1e-8)) {
            intersections.push(point);
          }
        });

        if (intersections.length === 2) {
          segments.push([intersections[0], intersections[1]]);
        } else if (intersections.length === 4) {
          const centerIsPositive = corners.reduce((sum, corner) => sum + corner.value, 0) >= 0;
          const firstPairing = centerIsPositive === (corners[0].value >= 0);
          const pairs = firstPairing ? [[0, 1], [2, 3]] : [[3, 0], [1, 2]];
          pairs.forEach(([a, b]) => segments.push([intersections[a], intersections[b]]));
        }
      }
    }
    return segments;
  }

  function drawNodalSegments(segments, toScreen) {
    if (!segments.length) return;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const [color, width] of [["rgba(12,16,14,.9)", 4], ["#e7f2dc", 1.5]]) {
      ctx.beginPath();
      segments.forEach(([a, b]) => {
        const start = toScreen(a.x, a.y);
        const end = toScreen(b.x, b.y);
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawTop() {
    const size = Math.min(state.width * 0.72, state.height * 0.78);
    const left = (state.width - size) / 2;
    const top = (state.height - size) / 2;
    const cells = 74;
    const cell = size / cells;
    for (let j = 0; j < cells; j++) {
      for (let i = 0; i < cells; i++) {
        const x = (i + 0.5) / cells;
        const y = 1 - (j + 0.5) / cells;
        ctx.fillStyle = colorFor(displacement(x, y, state.time));
        ctx.fillRect(left + i * cell, top + j * cell, cell + 0.6, cell + 0.6);
      }
    }
    drawNodalSegments(getNodalSegments(), (x, y) => ({
      x: left + x * size,
      y: top + (1 - y) * size
    }));
    ctx.strokeStyle = "rgba(228,237,221,.5)";
    ctx.lineWidth = 1;
    ctx.strokeRect(left, top, size, size);
    ctx.fillStyle = "#79847b";
    ctx.font = "9px SFMono-Regular,Consolas,monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const bottom = top + size;
    ctx.strokeStyle = "rgba(228,237,221,.65)";
    ctx.beginPath();
    for (const fraction of [0, 1]) {
      const x = left + fraction * size;
      ctx.moveTo(x, bottom);
      ctx.lineTo(x, bottom + 4);
      ctx.fillText(String(fraction), x, bottom + 13);
      const y = top + fraction * size;
      ctx.moveTo(left, y);
      ctx.lineTo(left - 4, y);
      ctx.fillText(String(1 - fraction), left - 11, y);
    }
    ctx.stroke();
    ctx.fillText("x", left + size / 2, bottom + 13);
    ctx.save();
    ctx.translate(left - 13, top + size / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("y", 0, 0);
    ctx.restore();
    drawProbe();
  }

  function topViewBounds() {
    const size = Math.min(state.width * 0.72, state.height * 0.78);
    return {
      size,
      left: (state.width - size) / 2,
      top: (state.height - size) / 2
    };
  }

  function probeScreenPosition() {
    if (state.view === "top") {
      const { size, left, top } = topViewBounds();
      return {
        x: left + state.probeX * size,
        y: top + (1 - state.probeY) * size
      };
    }
    const value = displacement(state.probeX, state.probeY, state.time);
    return project(state.probeX, state.probeY, value);
  }

  function drawProbe() {
    const value = displacement(state.probeX, state.probeY, state.time);
    const point = probeScreenPosition();
    if (state.view === "surface") {
      const baseline = project(state.probeX, state.probeY, 0);
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = "rgba(246,251,238,.8)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(baseline.x, baseline.y);
      ctx.lineTo(point.x, point.y);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(point.x, point.y, 9, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(13,18,15,.88)";
    ctx.fill();
    ctx.strokeStyle = "#f3f8ec";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(point.x, point.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = value >= 0 ? "#c4f06a" : "#76d8ce";
    ctx.fill();
    ctx.restore();
  }

  function drawSurface() {
    const vertices = [];
    for (let j = 0; j <= GRID; j++) {
      const row = [];
      for (let i = 0; i <= GRID; i++) {
        const x = i / GRID, y = j / GRID;
        const z = displacement(x, y, state.time);
        row.push({ ...project(x, y, z), membraneX: x, membraneY: y, z });
      }
      vertices.push(row);
    }
    const triangles = [];
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        const a = vertices[j][i], b = vertices[j][i + 1], c = vertices[j + 1][i], d = vertices[j + 1][i + 1];
        triangles.push([a, c, b], [b, c, d]);
      }
    }
    triangles.sort((a, b) => (a[0].depth + a[1].depth + a[2].depth) - (b[0].depth + b[1].depth + b[2].depth));
    triangles.forEach((tri) => {
      const avg = (tri[0].z + tri[1].z + tri[2].z) / 3;
      ctx.beginPath();
      ctx.moveTo(tri[0].x, tri[0].y);
      ctx.lineTo(tri[1].x, tri[1].y);
      ctx.lineTo(tri[2].x, tri[2].y);
      ctx.closePath();
      ctx.fillStyle = colorFor(avg, 0.97);
      ctx.fill();
      ctx.strokeStyle = "rgba(225,237,219,.1)";
      ctx.lineWidth = 0.48;
      ctx.stroke();
    });

    drawNodalSegments(getNodalSegments(), (x, y) => project(x, y, 0));

    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(222,235,216,.55)";
    ctx.beginPath();
    for (let i = 0; i <= GRID; i++) {
      const p = project(i / GRID, 0, 0);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    for (let i = 0; i <= GRID; i++) {
      const p = project(1, i / GRID, 0);
      ctx.lineTo(p.x, p.y);
    }
    for (let i = GRID; i >= 0; i--) {
      const p = project(i / GRID, 1, 0);
      ctx.lineTo(p.x, p.y);
    }
    for (let i = GRID; i >= 0; i--) {
      const p = project(0, i / GRID, 0);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath(); ctx.stroke();

    const origin = project(0, 0, 0);
    const axes = [
      { label: "x", end: project(1, 0, 0), color: "#76d8ce", dx: 9, dy: 2 },
      { label: "y", end: project(0, 1, 0), color: "#c4f06a", dx: -8, dy: 2 },
      { label: "z", end: project(0, 0, 1.05), color: "#f0a66c", dx: 0, dy: -10 }
    ];
    axes.forEach(({ label, end, color, dx, dy }) => {
      const angle = Math.atan2(end.y - origin.y, end.x - origin.x);
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(origin.x, origin.y);
      ctx.lineTo(end.x, end.y);
      ctx.lineTo(end.x - 7 * Math.cos(angle - 0.45), end.y - 7 * Math.sin(angle - 0.45));
      ctx.moveTo(end.x, end.y);
      ctx.lineTo(end.x - 7 * Math.cos(angle + 0.45), end.y - 7 * Math.sin(angle + 0.45));
      ctx.stroke();
      ctx.font = "12px SFMono-Regular, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, end.x + dx, end.y + dy);
    });
    drawProbe();
  }

  function drawProbeHistory() {
    const left = 68;
    const right = 24;
    const top = 62;
    const bottom = 54;
    const plotWidth = state.width - left - right;
    const plotHeight = state.height - top - bottom;
    const duration = state.windowDuration;
    if (plotWidth <= 0 || plotHeight <= 0 || duration <= 0) return;

    const components = modes.slice(0, state.count).map((mode) => ({
      amplitude: mode.amplitude
        * Math.sin(mode.m * Math.PI * state.probeX)
        * Math.sin(mode.n * Math.PI * state.probeY),
      omega: omega(mode)
    }));
    const maxOmega = Math.max(...components.map((component) => component.omega));
    const sampleCount = Math.min(12000, Math.max(300, Math.ceil(duration * maxOmega * 18 / (2 * Math.PI))));
    const samples = new Float32Array(sampleCount + 1);
    let minValue = Infinity;
    let maxValue = -Infinity;
    const valueAt = (time) => components.reduce(
      (sum, component) => sum + component.amplitude * Math.cos(component.omega * time),
      0
    );

    for (let index = 0; index <= sampleCount; index++) {
      const value = valueAt(duration * index / sampleCount);
      samples[index] = value;
      minValue = Math.min(minValue, value);
      maxValue = Math.max(maxValue, value);
    }

    const maxMagnitude = Math.max(Math.abs(minValue), Math.abs(maxValue));
    const range = maxMagnitude > 1e-10 ? maxMagnitude * 1.12 : 0.1;
    const low = -range;
    const high = range;
    const xAt = (time) => left + time / duration * plotWidth;
    const yAt = (value) => top + (high - value) / (high - low) * plotHeight;
    const plotBottom = top + plotHeight;

    ctx.save();
    ctx.font = "9px SFMono-Regular, Consolas, monospace";
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(222,235,216,.12)";
    ctx.fillStyle = "#879188";
    ctx.textBaseline = "middle";

    for (let tick = 0; tick <= 4; tick++) {
      const fraction = tick / 4;
      const value = low + fraction * (high - low);
      const y = yAt(value);
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(left + plotWidth, y);
      ctx.strokeStyle = Math.abs(value) < (high - low) / 1000
        ? "rgba(222,235,216,.4)"
        : "rgba(222,235,216,.12)";
      ctx.stroke();
      ctx.textAlign = "right";
      ctx.fillStyle = "#879188";
      ctx.fillText(String(Number(value.toPrecision(2))), left - 9, y);

      const time = fraction * duration;
      const x = xAt(time);
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, plotBottom);
      ctx.strokeStyle = "rgba(222,235,216,.1)";
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillText(time.toFixed(duration < 10 ? 2 : 1), x, plotBottom + 13);
    }

    ctx.strokeStyle = "rgba(222,235,216,.48)";
    ctx.beginPath();
    ctx.moveTo(left, top);
    ctx.lineTo(left, plotBottom);
    ctx.lineTo(left + plotWidth, plotBottom);
    ctx.stroke();

    ctx.beginPath();
    samples.forEach((value, index) => {
      const x = left + index / sampleCount * plotWidth;
      const y = yAt(value);
      if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = "#c4f06a";
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.stroke();

    const cursorX = xAt(state.time);
    const cursorY = yAt(valueAt(state.time));
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "rgba(118,216,206,.8)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cursorX, top);
    ctx.lineTo(cursorX, plotBottom);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(cursorX, cursorY, 4, 0, Math.PI * 2);
    ctx.fillStyle = "#76d8ce";
    ctx.fill();

    ctx.fillStyle = "#b8c2b9";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "right";
    ctx.textAlign = "center";
    ctx.fillStyle = "#9ca69d";
    ctx.fillText("Time (s)", left + plotWidth / 2, plotBottom + 36);
    ctx.translate(18, top + plotHeight / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("Displacement u", 0, 0);
    ctx.restore();
  }

  function draw() {
    updateProbeReadout();
    if (!state.width || !state.height) return;
    ctx.clearRect(0, 0, state.width, state.height);
    if (state.view === "top") drawTop();
    else if (state.view === "history") drawProbeHistory();
    else drawSurface();
  }

  function updateTime(value) {
    state.time = Number(value);
    timeSlider.value = state.time;
    updateRange(timeSlider);
    document.getElementById("time-readout").textContent = `${state.time.toFixed(3)} / ${state.windowDuration.toFixed(3)} s`;
    draw();
  }

  function setPlaying(playing) {
    state.playing = playing;
    playButton.setAttribute("aria-label", playing ? "Pause animation" : "Play animation");
    playButton.title = playing ? "Pause" : "Play";
    playButton.innerHTML = playing
      ? '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M4 3.2h2.7v9.6H4zm5.3 0H12v9.6H9.3z"/></svg>'
      : '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M5 3.2c0-.5.55-.8.98-.54l7.1 4.3a1.2 1.2 0 0 1 0 2.08l-7.1 4.3A.64.64 0 0 1 5 12.8z"/></svg>';
  }

  function animate(timestamp) {
    if (state.playing) {
      if (state.lastFrame) {
        const delta = Math.min((timestamp - state.lastFrame) / 1000, 0.05);
        const next = state.time + delta;
        updateTime(next >= state.windowDuration ? next % state.windowDuration : next);
      }
      state.lastFrame = timestamp;
    } else {
      state.lastFrame = 0;
    }
    requestAnimationFrame(animate);
  }

  const modeCountButtons = [...document.querySelectorAll(".mode-switch button")];
  function setModeCount(count) {
    state.count = count;
    modeCountButtons.forEach((button) => {
      const active = Number(button.dataset.count) === count;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    modeCards[1].hidden = count !== 2;
    updateReadouts();
    draw();
  }
  modeCountButtons.forEach((button) => {
    button.addEventListener("click", () => {
      setModeCount(Number(button.dataset.count));
    });
  });

  document.getElementById("load-mode-example").addEventListener("click", () => {
    const exampleModes = [
      { m: 5, n: 5, amplitude: 1 },
      { m: 1, n: 7, amplitude: 1 }
    ];
    exampleModes.forEach((example, index) => {
      Object.assign(modes[index], example);
      const card = modeCards[index];
      card.querySelectorAll("select[data-param]").forEach((select) => {
        select.value = String(example[select.dataset.param]);
      });
      const amplitudeSlider = card.querySelector('input[data-param="amplitude"]');
      amplitudeSlider.value = String(example.amplitude);
      document.getElementById(`amp-value-${index}`).textContent = signed(example.amplitude);
      updateRange(amplitudeSlider);
    });
    setModeCount(2);
    updateTime(0);
  });

  document.querySelectorAll(".view-toggle button").forEach((button) => {
    button.addEventListener("click", () => {
      state.view = button.dataset.view;
      document.querySelectorAll(".view-toggle button").forEach((item) => {
        const active = item === button;
        item.classList.toggle("active", active);
        item.setAttribute("aria-pressed", String(active));
      });
      const historyView = state.view === "history";
      viewLabel.textContent = historyView
        ? "GRAPH OF PROBED POINT DISPLACEMENT VS. TIME"
        : state.view === "top" ? "2D PERSPECTIVE OF (X,Y) ∈ [0,1]²" : "3D PERSPECTIVE OF (X,Y) ∈ [0,1]²";
      panelTitle.textContent = historyView ? "PROBE DISPLACEMENT" : "MEMBRANE DISPLACEMENT";
      surfaceLegend.hidden = historyView;
      //dragHint.hidden = state.view !== "surface";
      canvas.setAttribute("aria-label", historyView
        ? "Graph of probed point displacement over the full time interval"
        : state.view === "top"
          ? "Top view of membrane displacement over the unit square"
          : "Animated 3D surface of membrane displacement");
      canvas.style.cursor = state.view === "top" ? "crosshair" : state.view === "surface" ? "grab" : "default";
      draw();
    });
  });

  probeForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const number = "[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)";
    const pattern = new RegExp(`^(?:\\(\\s*(${number})\\s*,\\s*(${number})\\s*\\)|(${number})\\s*,\\s*(${number}))$`);
    const match = probeQuery.value.trim().match(pattern);
    const x = Number(match?.[1] ?? match?.[3]);
    const y = Number(match?.[2] ?? match?.[4]);
    if (!match || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) {
      probeStatus.textContent = "Enter two coordinates from 0 to 1, such as 0.25, 0.70.";
      probeStatus.classList.add("error");
      return;
    }
    probeStatus.textContent = "Point located. Its displacement updates with the wave.";
    probeStatus.classList.remove("error");
    setProbe(x, y);
  });

  document.getElementById("speed-slider").addEventListener("input", (event) => {
    state.speed = Number(event.target.value);
    document.getElementById("speed-value").textContent = state.speed.toFixed(2);
    updateRange(event.target);
    updateReadouts();
    draw();
  });
  timeSlider.addEventListener("input", (event) => {
    setPlaying(false);
    updateTime(event.target.value);
  });
  playButton.addEventListener("click", () => setPlaying(!state.playing));
  document.getElementById("reset-button").addEventListener("click", () => {
    setPlaying(false);
    updateTime(0);
  });

  let pointer = null;
  function pointerCoordinates(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * state.width / rect.width,
      y: (event.clientY - rect.top) * state.height / rect.height
    };
  }

  function nearestSurfacePoint(target) {
    let bestX = state.probeX;
    let bestY = state.probeY;
    const distanceSquared = (x, y) => {
      const z = displacement(x, y, state.time);
      const point = project(x, y, z);
      return (point.x - target.x) ** 2 + (point.y - target.y) ** 2;
    };
    let bestDistance = distanceSquared(bestX, bestY);
    let step = 1 / GRID;
    for (let iteration = 0; iteration < 22 && step > 0.00005; iteration++) {
      let improved = false;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          if (dx === 0 && dy === 0) continue;
          const x = Math.max(0, Math.min(1, bestX + dx * step));
          const y = Math.max(0, Math.min(1, bestY + dy * step));
          const distance = distanceSquared(x, y);
          if (distance < bestDistance) {
            bestX = x;
            bestY = y;
            bestDistance = distance;
            improved = true;
          }
        }
      }
      if (!improved) step *= 0.5;
    }
    return { x: bestX, y: bestY };
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (state.view === "history") return;
    const point = pointerCoordinates(event);
    if (state.view === "top") {
      const { size, left, top } = topViewBounds();
      if (point.x < left || point.x > left + size || point.y < top || point.y > top + size) return;
      pointer = { id: event.pointerId, mode: "probe" };
      canvas.setPointerCapture(event.pointerId);
      setProbe((point.x - left) / size, 1 - (point.y - top) / size);
      return;
    }

    const marker = probeScreenPosition();
    const distanceToProbe = Math.hypot(point.x - marker.x, point.y - marker.y);
    pointer = {
      id: event.pointerId,
      mode: distanceToProbe < 18 ? "probe" : "rotate",
      x: event.clientX,
      y: event.clientY
    };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!pointer || pointer.id !== event.pointerId) return;
    if (pointer.mode === "probe") {
      const point = pointerCoordinates(event);
      if (state.view === "top") {
        const { size, left, top } = topViewBounds();
        setProbe((point.x - left) / size, 1 - (point.y - top) / size);
      } else {
        const nearest = nearestSurfacePoint(point);
        setProbe(nearest.x, nearest.y);
      }
      return;
    }
    const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
    pointer.x = event.clientX; pointer.y = event.clientY;
    state.yaw -= dx * 0.008;
    state.pitch = Math.max(0.35, Math.min(1.42, state.pitch + dy * 0.006));
    draw();
  });
  canvas.addEventListener("pointerup", () => {
    if (pointer?.mode === "probe") {
      probeStatus.textContent = "Point selected. Its displacement updates with the wave.";
      probeStatus.classList.remove("error");
    }
    pointer = null;
  });
  canvas.addEventListener("pointercancel", () => { pointer = null; });

  updateRange(timeSlider);
  updateRange(document.getElementById("speed-slider"));
  updateReadouts();
  new ResizeObserver(resize).observe(canvas);
  window.addEventListener("resize", resize);
  resize();
  setPlaying(true);
  requestAnimationFrame(animate);
})();

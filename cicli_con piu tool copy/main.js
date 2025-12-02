// Application state
let chart;
let cycleDetector;
let cycleMomentum;
let currentSymbol = 'SUIUSDT';
let currentTimeframe = '1m';
let isLoading = false;
let currentManualCycle = null; // {startIndex, endIndex}

// Timeframe mapping for Binance API
const timeframeMap = {
    '1m': '1m',
    '5m': '5m',
    '15m': '15m',
    '30m': '30m',
    '1h': '1h',
    '4h': '4h',
    '1d': '1d'
};

// Initialize application
document.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('chart-canvas');
    chart = new CandlestickChart(canvas);
    cycleDetector = new CycleDetector();
    cycleMomentum = new CycleSwingMomentum();

    setupEventListeners();
    loadChartData();
});

function setupEventListeners() {
    // Cryptocurrency selector
    const cryptoSelect = document.getElementById('crypto-select');
    cryptoSelect.addEventListener('change', (e) => {
        currentSymbol = e.target.value;
        loadChartData();
    });

    // Timeframe buttons
    const tfButtons = document.querySelectorAll('.tf-btn');
    tfButtons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            tfButtons.forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            currentTimeframe = e.target.dataset.timeframe;
            loadChartData();
        });
    });

    // Reset button
    document.getElementById('reset-btn').addEventListener('click', () => {
        chart.reset();
    });

    // Refresh button
    document.getElementById('refresh-btn').addEventListener('click', () => {
        loadChartData();
    });

    // Cycle Indicator Controls
    const updateConfig = () => {
        chart.updateConfig({
            showLabels: document.getElementById('show-labels').checked,
            showParabola: document.getElementById('show-parabola').checked,
            showMin: document.getElementById('show-min').checked
        });
    };

    document.getElementById('show-labels').addEventListener('change', updateConfig);
    document.getElementById('show-parabola').addEventListener('change', updateConfig);
    document.getElementById('show-min').addEventListener('change', updateConfig);

    // Momentum Rule Toggle
    document.getElementById('use-momentum-rule').addEventListener('change', () => {
        loadChartData(); // Re-run detection
    });



    // Make Stats Window Draggable
    makeDraggable(document.getElementById('stats-window'));

    // Projections Toggle
    document.getElementById('show-projections').addEventListener('change', (e) => {
        chart.updateConfig({ showProjections: e.target.checked });
    });

    // Inverse Cycles Toggle
    document.getElementById('invert-cycles').addEventListener('change', () => {
        loadChartData();
    });

    // Priority 24 Bars Toggle
    document.getElementById('priority-24-bars').addEventListener('change', () => {
        loadChartData();
    });

    // Custom Duration Toggle
    const customDurationCheckbox = document.getElementById('use-custom-duration');
    const customInputs = document.getElementById('custom-duration-inputs');

    customDurationCheckbox.addEventListener('change', (e) => {
        if (e.target.checked) {
            customInputs.style.opacity = '1';
            customInputs.style.pointerEvents = 'auto';
        } else {
            customInputs.style.opacity = '0.5';
            customInputs.style.pointerEvents = 'none';
        }
        loadChartData();
    });

    document.getElementById('custom-min').addEventListener('change', () => loadChartData());
    document.getElementById('custom-max').addEventListener('change', () => loadChartData());

    // Momentum Parameters
    const momInputs = ['mom-cycs', 'mom-lbl', 'mom-lbr', 'mom-min', 'mom-max'];
    momInputs.forEach(id => {
        document.getElementById(id).addEventListener('change', () => loadChartData());
    });

    // Manual Cycle Controls
    const manualBtn = document.getElementById('manual-mode-btn');
    const clearManualBtn = document.getElementById('clear-manual-btn');

    manualBtn.addEventListener('click', () => {
        chart.manualMode = true;
        chart.manualPoints = [];
        chart.canvas.style.cursor = 'crosshair';
        // Visual feedback?
        manualBtn.textContent = 'Click Start & End...';
        setTimeout(() => manualBtn.textContent = 'Set Manual', 2000);
    });

    clearManualBtn.addEventListener('click', () => {
        currentManualCycle = null;
        chart.manualPoints = [];
        loadChartData();
    });

    // Chart Callback
    chart.onManualCycleComplete = (startPoint, endPoint) => {
        currentManualCycle = {
            startIndex: startPoint.index,
            endIndex: endPoint.index
        };
        console.log('Manual Cycle Set:', currentManualCycle);
        loadChartData();
    };
}

function makeDraggable(element) {
    let pos1 = 0, pos2 = 0, pos3 = 0, pos4 = 0;
    const header = document.getElementById(element.id + "header") || element.querySelector('.window-header');

    if (header) {
        // if present, the header is where you move the DIV from:
        header.onmousedown = dragMouseDown;
    } else {
        // otherwise, move the DIV from anywhere inside the DIV:
        element.onmousedown = dragMouseDown;
    }

    function dragMouseDown(e) {
        e = e || window.event;
        e.preventDefault();
        // get the mouse cursor position at startup:
        pos3 = e.clientX;
        pos4 = e.clientY;
        document.onmouseup = closeDragElement;
        // call a function whenever the cursor moves:
        document.onmousemove = elementDrag;
    }

    function elementDrag(e) {
        e = e || window.event;
        e.preventDefault();
        // calculate the new cursor position:
        pos1 = pos3 - e.clientX;
        pos2 = pos4 - e.clientY;
        pos3 = e.clientX;
        pos4 = e.clientY;
        // set the element's new position:
        element.style.top = (element.offsetTop - pos2) + "px";
        element.style.left = (element.offsetLeft - pos1) + "px";
    }

    function closeDragElement() {
        // stop moving when mouse button is released:
        document.onmouseup = null;
        document.onmousemove = null;
    }
}

let ws = null;

async function loadChartData() {
    if (isLoading) return;

    isLoading = true;
    showLoading();

    try {
        const interval = timeframeMap[currentTimeframe];
        const limit = 1500; // Increased history for backtesting

        // Binance API endpoint
        const url = `https://api.binance.com/api/v3/klines?symbol=${currentSymbol}&interval=${interval}&limit=${limit}`;

        const response = await fetch(url);

        if (!response.ok) {
            throw new Error(`Failed to fetch data: ${response.statusText}`);
        }

        const data = await response.json();

        // Transform Binance data to our format
        // Binance kline format: [openTime, open, high, low, close, volume, closeTime, ...]
        const candlesticks = data.map(candle => ({
            time: candle[0], // Open time
            open: parseFloat(candle[1]),
            high: parseFloat(candle[2]),
            low: parseFloat(candle[3]),
            close: parseFloat(candle[4]),
            volume: parseFloat(candle[5])
        }));

        chart.setData(candlesticks);

        // Initial Calculation
        recalculateIndicatorsAndCycles(candlesticks);

        hideLoading();

        // Start WebSocket for live updates
        startWebSocket(currentSymbol, interval);

    } catch (error) {
        console.error('Error loading chart data:', error);
        hideLoading();
        showError(`Failed to load chart data: ${error.message}`);
    } finally {
        isLoading = false;
    }
}

function recalculateIndicatorsAndCycles(candlesticks) {
    // Calculate Momentum
    const closes = candlesticks.map(c => c.close);
    const highs = candlesticks.map(c => c.high);
    const lows = candlesticks.map(c => c.low);

    // Update Momentum Parameters
    cycleMomentum.cycs = parseInt(document.getElementById('mom-cycs').value) || 50;
    cycleMomentum.lbL = parseInt(document.getElementById('mom-lbl').value) || 5;
    cycleMomentum.lbR = parseInt(document.getElementById('mom-lbr').value) || 5;
    cycleMomentum.rangeLower = parseInt(document.getElementById('mom-min').value) || 5;
    cycleMomentum.rangeUpper = parseInt(document.getElementById('mom-max').value) || 60;

    const momentumValues = cycleMomentum.calculate(closes);
    chart.setMomentum(momentumValues);

    // Detect Divergences
    const divergences = cycleMomentum.detectDivergences(momentumValues, highs, lows);
    chart.setDivergences(divergences);

    // Detect Cycles
    const useMomentum = document.getElementById('use-momentum-rule').checked;
    const invertCycles = document.getElementById('invert-cycles').checked;

    const useCustomDuration = document.getElementById('use-custom-duration').checked;
    let minDuration = 24;
    let maxDuration = 44;

    if (useCustomDuration) {
        minDuration = parseInt(document.getElementById('custom-min').value) || 24;
        maxDuration = parseInt(document.getElementById('custom-max').value) || 44;
    }

    const priorityMinDuration = document.getElementById('priority-24-bars').checked;

    // Detect cycles in current mode
    const cycles = cycleDetector.detectCycles(candlesticks, useMomentum, momentumValues, invertCycles, minDuration, maxDuration, priorityMinDuration, currentManualCycle);
    chart.setCycles(cycles);

    // Always detect inverted cycles in background for target line calculation
    let invertedCyclesForTarget = null;
    if (!invertCycles) {
        invertedCyclesForTarget = cycleDetector.detectCycles(candlesticks, useMomentum, momentumValues, true, minDuration, maxDuration);
    }

    updateStatistics(cycles, invertedCyclesForTarget);
}

function startWebSocket(symbol, interval) {
    if (ws) {
        ws.close();
    }

    const wsUrl = `wss://stream.binance.com:9443/ws/${symbol.toLowerCase()}@kline_${interval}`;
    ws = new WebSocket(wsUrl);

    ws.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.e === 'kline') {
            const k = message.k;
            const candle = {
                time: k.t,
                open: parseFloat(k.o),
                high: parseFloat(k.h),
                low: parseFloat(k.l),
                close: parseFloat(k.c),
                volume: parseFloat(k.v)
            };

            updateChartData(candle, k.x);
        }
    };

    ws.onerror = (error) => {
        console.error('WebSocket error:', error);
    };
}

function updateChartData(newCandle, isClosed) {
    const currentData = chart.data;
    if (currentData.length === 0) return;

    const lastCandle = currentData[currentData.length - 1];

    if (newCandle.time === lastCandle.time) {
        // Update existing candle
        currentData[currentData.length - 1] = newCandle;
    } else {
        // New candle started
        currentData.push(newCandle);
        // Keep limit to avoid memory issues (optional, but good practice)
        if (currentData.length > 1000) {
            currentData.shift();
        }
    }

    // Update Chart Data (this triggers a redraw of candles)
    chart.setData(currentData);

    // Recalculate everything
    recalculateIndicatorsAndCycles(currentData);
}

function updateStatistics(cycles, invertedCyclesForTarget = null) {
    const countEl = document.getElementById('stat-count');
    const avgDurEl = document.getElementById('stat-avg-duration');
    const stdDevEl = document.getElementById('stat-std-dev');
    const avgDropEl = document.getElementById('stat-avg-drop');

    if (!cycles || cycles.length === 0) {
        countEl.textContent = '0';
        avgDurEl.textContent = '-';
        stdDevEl.textContent = '-';
        avgDropEl.textContent = '-';
        chart.setTargetLine(null);
        return;
    }

    // Count
    countEl.textContent = cycles.length;

    // Duration Stats
    const durations = cycles.map(c => c.duration);
    const totalDuration = durations.reduce((a, b) => a + b, 0);
    const avgDuration = totalDuration / cycles.length;

    const variance = durations.reduce((a, b) => a + Math.pow(b - avgDuration, 2), 0) / cycles.length;
    const stdDev = Math.sqrt(variance);

    avgDurEl.textContent = avgDuration.toFixed(2) + ' bars';
    stdDevEl.textContent = stdDev.toFixed(2);

    // Drop/Rise Stats - calculate for display
    const drops = cycles.map(c => {
        if (c.type === 'inverted') {
            // For inverted: calculate drop from max to end
            return ((c.maxPrice - c.endPrice) / c.maxPrice) * 100;
        } else {
            // For normal: calculate drop from start(high) to min(low)
            return ((c.startPrice - c.minPrice) / c.startPrice) * 100;
        }
    });
    const totalDrop = drops.reduce((a, b) => a + b, 0);
    const avgDrop = totalDrop / cycles.length;
    avgDropEl.textContent = avgDrop.toFixed(2) + '%';

    // Calculate and set target line if we have inverted cycles data
    // The line appears as soon as the previous cycle is closed
    // It serves as a target for the next cycle being constructed
    if (invertedCyclesForTarget && invertedCyclesForTarget.length > 0) {
        const lastInvertedCycle = invertedCyclesForTarget[invertedCyclesForTarget.length - 1];

        // Check if the cycle is closed: the end should not be at the very last candle
        const candlesticks = chart.data;
        const isCycleClosed = lastInvertedCycle.endIndex < candlesticks.length - 1;

        if (isCycleClosed) {
            // Use avgDrop (from visible cycles) as requested
            const targetPrice = lastInvertedCycle.endPrice - (lastInvertedCycle.endPrice * avgDrop / 100);

            console.log('Target Line set:', {
                lastCycleEndPrice: lastInvertedCycle.endPrice,
                lastCycleDuration: lastInvertedCycle.duration,
                lastCycleEndIndex: lastInvertedCycle.endIndex,
                usedAvgDrop: avgDrop,
                targetPrice: targetPrice
            });

            chart.setTargetLine(targetPrice, avgDrop);
        } else {
            console.log('Target Line NOT set - cycle still open:', {
                lastCycleDuration: lastInvertedCycle.duration,
                lastCycleEndIndex: lastInvertedCycle.endIndex,
                totalCandles: candlesticks.length
            });
            chart.setTargetLine(null);
        }
    } else {
        chart.setTargetLine(null);
    }

    // Rolling Median Chart
    const rollingMedians = calculateRollingMedian(cycles, 10);
    drawStatsChart(rollingMedians);

    // Inverted Cycle Stats (High-to-High analysis)
    // We need the list of Inverted Cycles.
    // If 'cycles' are inverted, use them. If not, use 'invertedCyclesForTarget'.
    let invertedCycles = (cycles.length > 0 && cycles[0].type === 'inverted') ? cycles : invertedCyclesForTarget;

    // Limit to last 10 cycles for statistics
    if (invertedCycles && invertedCycles.length > 10) {
        invertedCycles = invertedCycles.slice(-10);
    }

    const greenPreEl = document.getElementById('stat-green-pre');
    const redPostEl = document.getElementById('stat-red-post');
    const volPreEl = document.getElementById('stat-vol-pre');
    const volPostEl = document.getElementById('stat-vol-post');

    if (invertedCycles && invertedCycles.length > 0) {
        let totalGreenPre = 0;
        let totalRedPost = 0;
        let totalVolDeltaPre = 0;
        let totalVolDeltaPost = 0;
        let count = 0;
        let volCountPre = 0;
        let volCountPost = 0;

        const candles = chart.data; // Access global chart data

        invertedCycles.forEach(cycle => {
            const peakIndex = cycle.maxIndex;
            // Ensure we have enough data: 13 bars before and 13 bars after
            if (peakIndex < 13 || peakIndex > candles.length - 14) return;

            // 1. Green Candles Before Peak (Consecutive)
            let greenPre = 0;
            for (let i = peakIndex - 1; i >= cycle.startIndex; i--) {
                if (candles[i].close > candles[i].open) {
                    greenPre++;
                } else {
                    break;
                }
            }
            totalGreenPre += greenPre;

            // 2. Red Candles After Peak (Consecutive)
            let redPost = 0;
            for (let i = peakIndex + 1; i <= cycle.endIndex; i++) {
                if (candles[i].close < candles[i].open) {
                    redPost++;
                } else {
                    break;
                }
            }
            totalRedPost += redPost;

            // 3. Volume Delta Pre (3 bars vs 10 bars)
            // 3 bars: Peak-1, Peak-2, Peak-3
            // 10 bars: Peak-4 ... Peak-13
            let volPre3 = 0;
            for (let i = 1; i <= 3; i++) volPre3 += candles[peakIndex - i].volume;
            volPre3 /= 3;

            let volPre10 = 0;
            for (let i = 4; i <= 13; i++) volPre10 += candles[peakIndex - i].volume;
            volPre10 /= 10;

            if (volPre10 > 0) {
                const delta = ((volPre3 - volPre10) / volPre10) * 100;
                totalVolDeltaPre += delta;
                volCountPre++;
            }

            // 4. Volume Delta Post (3 bars vs 10 bars)
            // 3 bars: Peak+1, Peak+2, Peak+3
            // 10 bars: Peak+4 ... Peak+13
            let volPost3 = 0;
            for (let i = 1; i <= 3; i++) volPost3 += candles[peakIndex + i].volume;
            volPost3 /= 3;

            let volPost10 = 0;
            for (let i = 4; i <= 13; i++) volPost10 += candles[peakIndex + i].volume;
            volPost10 /= 10;

            if (volPost10 > 0) {
                const delta = ((volPost3 - volPost10) / volPost10) * 100;
                totalVolDeltaPost += delta;
                volCountPost++;
            }

            count++;
        });

        if (count > 0) {
            greenPreEl.textContent = (totalGreenPre / count).toFixed(1);
            redPostEl.textContent = (totalRedPost / count).toFixed(1);

            if (volCountPre > 0) {
                const avgVolPre = totalVolDeltaPre / volCountPre;
                volPreEl.textContent = (avgVolPre > 0 ? '+' : '') + avgVolPre.toFixed(1) + '%';
                volPreEl.style.color = avgVolPre > 0 ? '#10b981' : '#ef4444';
            } else {
                volPreEl.textContent = '-';
                volPreEl.style.color = 'inherit';
            }

            if (volCountPost > 0) {
                const avgVolPost = totalVolDeltaPost / volCountPost;
                volPostEl.textContent = (avgVolPost > 0 ? '+' : '') + avgVolPost.toFixed(1) + '%';
                volPostEl.style.color = avgVolPost > 0 ? '#10b981' : '#ef4444';
            } else {
                volPostEl.textContent = '-';
                volPostEl.style.color = 'inherit';
            }

        } else {
            greenPreEl.textContent = '-';
            redPostEl.textContent = '-';
            volPreEl.textContent = '-';
            volPostEl.textContent = '-';
            volPreEl.style.color = 'inherit';
            volPostEl.style.color = 'inherit';
        }
    } else {
        greenPreEl.textContent = '-';
        redPostEl.textContent = '-';
        volPreEl.textContent = '-';
        volPostEl.textContent = '-';
        volPreEl.style.color = 'inherit';
        volPostEl.style.color = 'inherit';
    }
}

function calculateRollingMedian(cycles, windowSize) {
    if (cycles.length < windowSize) return [];

    const medians = [];
    const durations = cycles.map(c => c.duration);

    for (let i = windowSize - 1; i < durations.length; i++) {
        const window = durations.slice(i - windowSize + 1, i + 1);
        // Sort to find median
        window.sort((a, b) => a - b);
        const mid = Math.floor(window.length / 2);
        const median = window.length % 2 !== 0 ? window[mid] : (window[mid - 1] + window[mid]) / 2;
        medians.push(median);
    }
    return medians;
}

function drawStatsChart(data) {
    const canvas = document.getElementById('stats-chart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;

    ctx.clearRect(0, 0, width, height);

    if (data.length === 0) {
        ctx.fillStyle = '#9ca3af';
        ctx.font = '12px Inter';
        ctx.textAlign = 'center';
        ctx.fillText('Not enough data (need 10+ cycles)', width / 2, height / 2);
        return;
    }

    // Scale
    const minVal = Math.min(...data) * 0.9;
    const maxVal = Math.max(...data) * 1.1;
    const range = maxVal - minVal || 1;

    const padding = 10;
    const plotWidth = width - padding * 2;
    const plotHeight = height - padding * 2;

    const xStep = plotWidth / (data.length - 1 || 1);

    // Draw Line
    ctx.beginPath();
    ctx.strokeStyle = '#6366f1'; // Accent color
    ctx.lineWidth = 2;

    data.forEach((val, i) => {
        const x = padding + i * xStep;
        const y = height - padding - ((val - minVal) / range) * plotHeight;

        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    });

    ctx.stroke();

    // Draw Points
    ctx.fillStyle = '#8b5cf6';
    data.forEach((val, i) => {
        const x = padding + i * xStep;
        const y = height - padding - ((val - minVal) / range) * plotHeight;

        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
    });
}

function showLoading() {
    const loading = document.getElementById('loading');
    loading.classList.remove('hidden');
}

function hideLoading() {
    const loading = document.getElementById('loading');
    loading.classList.add('hidden');
}

function showError(message) {
    // Create error notification
    const errorDiv = document.createElement('div');
    errorDiv.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: linear-gradient(135deg, #ef4444, #dc2626);
        color: white;
        padding: 1rem 1.5rem;
        border-radius: 12px;
        box-shadow: 0 4px 12px rgba(239, 68, 68, 0.3);
        z-index: 1000;
        animation: slideInRight 0.3s ease-out;
        font-family: Inter, sans-serif;
        max-width: 400px;
    `;
    errorDiv.textContent = message;

    document.body.appendChild(errorDiv);

    // Auto-remove after 5 seconds
    setTimeout(() => {
        errorDiv.style.animation = 'slideOutRight 0.3s ease-out';
        setTimeout(() => errorDiv.remove(), 300);
    }, 5000);
}

// Add animation keyframes
const style = document.createElement('style');
style.textContent = `
    @keyframes slideInRight {
        from {
            transform: translateX(100%);
            opacity: 0;
        }
        to {
            transform: translateX(0);
            opacity: 1;
        }
    }
    
    @keyframes slideOutRight {
        from {
            transform: translateX(0);
            opacity: 1;
        }
        to {
            transform: translateX(100%);
            opacity: 0;
        }
    }
`;
document.head.appendChild(style);

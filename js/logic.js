// ScoreZ Live Match Logic

let activeMatch = null;
let teamBatting = null;
let teamBowling = null;

// Application State
let state = {
    innings: 1,
    totalRuns: 0,
    totalWickets: 0,
    totalBalls: 0, // balls bowled in current innings
    target: null,

    // Active players ids
    strikerId: null,
    nonStrikerId: null,
    bowlerId: null,

    // Player stats for current innings
    batterStats: {}, // id -> { runs, balls, boundaries, sixes, status }
    bowlerStats: {}, // id -> { balls, runs, wickets, maidens }

    // Over timeline
    currentOverBalls: [] // Array of string representations like "1", "W", "1wd"
};

// UI Elements
const els = {
    totalRuns: document.getElementById('total-runs'),
    totalWickets: document.getElementById('total-wickets'),
    totalOvers: document.getElementById('total-overs'),
    maxOvers: document.getElementById('max-overs'),
    runRate: document.getElementById('run-rate'),
    targetScore: document.getElementById('target-score'),
    
    strikerName: document.getElementById('striker-name'),
    strikerRuns: document.getElementById('striker-runs'),
    strikerBalls: document.getElementById('striker-balls'),

    nonStrikerName: document.getElementById('non-striker-name'),
    nonStrikerRuns: document.getElementById('non-striker-runs'),
    nonStrikerBalls: document.getElementById('non-striker-balls'),

    bowlerName: document.getElementById('bowler-name'),
    bowlerOvers: document.getElementById('bowler-overs'),
    bowlerRuns: document.getElementById('bowler-runs'),
    bowlerWickets: document.getElementById('bowler-wickets'),

    recentBalls: document.getElementById('recent-balls'),
    
    playerModal: document.getElementById('playerModal'),
    wicketModal: document.getElementById('wicketModal')
};

// Selection Context
let selectingRole = null; // 'striker', 'non-striker', 'bowler'

function init() {
    activeMatch = Store.getActiveMatch();
    
    if (!activeMatch) {
        alert("No active match found! Redirecting to setup...");
        window.location.href = 'match-setup.html';
        return;
    }

    els.maxOvers.textContent = activeMatch.overs;

    // Determine Batting and Bowling Teams based on toss
    // For MVP: team1 bats first always
    if (state.innings === 1) {
        teamBatting = Store.getTeam(activeMatch.team1Id);
        teamBowling = Store.getTeam(activeMatch.team2Id);
    } else {
        teamBatting = Store.getTeam(activeMatch.team2Id);
        teamBowling = Store.getTeam(activeMatch.team1Id);
    }

    document.getElementById('match-title').textContent = `${teamBatting.name} vs ${teamBowling.name}`;

    // Initialize stats tracking for all players
    teamBatting.players.forEach(p => {
        state.batterStats[p.id] = { name: p.name, runs: 0, balls: 0, status: 'yet-to-bat' };
    });
    
    teamBowling.players.forEach(p => {
        state.bowlerStats[p.id] = { name: p.name, balls: 0, runs: 0, wickets: 0 };
    });

    // Populate initial state from local storage if resuming (ToDo: persistence logic)
    render();
}

// --------- Scoring Functions ---------

function addRuns(runs) {
    if (!validateActivePlayers()) return;

    // Update Totals
    state.totalRuns += runs;
    state.totalBalls += 1; // Valid ball

    // Update Striker
    state.batterStats[state.strikerId].runs += runs;
    state.batterStats[state.strikerId].balls += 1;

    // Update Bowler
    state.bowlerStats[state.bowlerId].runs += runs;
    state.bowlerStats[state.bowlerId].balls += 1;

    // Add to Timeline
    recordBallDisplay(runs === 4 ? "4" : runs === 6 ? "6" : runs.toString());

    // Rotate strike if odd runs
    if (runs % 2 !== 0) rotateStrike();

    checkOverCompletion();
    render();
}

function addExtra(type) {
    if (!validateActivePlayers()) return;

    if (type === 'wide') {
        state.totalRuns += 1;
        state.bowlerStats[state.bowlerId].runs += 1;
        recordBallDisplay('1wd');
    } 
    else if (type === 'no-ball') {
        state.totalRuns += 1;
        state.bowlerStats[state.bowlerId].runs += 1;
        recordBallDisplay('1nb');
    }
    else if (type === 'bye' || type === 'leg-bye') {
        // Assume 1 run for simplicity, MVP level
        state.totalRuns += 1;
        state.totalBalls += 1;
        state.batterStats[state.strikerId].balls += 1;
        state.bowlerStats[state.bowlerId].balls += 1;
        recordBallDisplay(type === 'bye' ? '1b' : '1lb');
        rotateStrike();
        checkOverCompletion();
    }
    
    render();
}

// --------- Wickets ---------

document.getElementById('wicket-type').addEventListener('change', (e) => {
    document.getElementById('run-out-runs-group').style.display = e.target.value === 'run-out' ? 'block' : 'none';
});

function addWicket() {
    if (!validateActivePlayers()) return;
    document.getElementById('run-out-runs-group').style.display = 'none';
    document.getElementById('wicket-type').value = 'bowled';
    els.wicketModal.classList.add('active');
}

function confirmWicket() {
    const type = document.getElementById('wicket-type').value;
    const runs = type === 'run-out' ? parseInt(document.getElementById('run-out-runs').value) || 0 : 0;

    // Update totals
    state.totalRuns += runs;
    state.totalWickets += 1;
    state.totalBalls += 1;

    // Update Stats
    state.batterStats[state.strikerId].status = 'out';
    state.batterStats[state.strikerId].balls += 1;
    if (runs > 0) state.batterStats[state.strikerId].runs += runs;

    if (type !== 'run-out') {
        state.bowlerStats[state.bowlerId].wickets += 1;
    }
    state.bowlerStats[state.bowlerId].balls += 1;
    state.bowlerStats[state.bowlerId].runs += runs;

    recordBallDisplay('W');

    // Remove striker from active
    state.strikerId = null;
    els.wicketModal.classList.remove('active');

    checkOverCompletion();
    
    // Check if innings over (10 wickets)
    if (state.totalWickets >= 10) {
        handleInningsEnd();
    } else {
        render();
        // Force select new batsman
        setTimeout(() => openPlayerSelect('striker'), 300);
    }
}

// --------- Utilities ---------

function recordBallDisplay(str) {
    state.currentOverBalls.push(str);
}

function checkOverCompletion() {
    if (state.totalBalls > 0 && state.totalBalls % 6 === 0) {
        // Over Complete
        rotateStrike();
        state.bowlerId = null; // Must select new bowler
        
        // Check if innings over by overs
        if ((state.totalBalls / 6) >= activeMatch.overs) {
            handleInningsEnd();
            return;
        }

        setTimeout(() => {
            alert("End of Over!");
            state.currentOverBalls = [];
            openPlayerSelect('bowler');
            render();
        }, 300);
    }
}

function formatOvers(balls) {
    const full = Math.floor(balls / 6);
    const rem = balls % 6;
    return `${full}.${rem}`;
}

function rotateStrike() {
    const temp = state.strikerId;
    state.strikerId = state.nonStrikerId;
    state.nonStrikerId = temp;
}

function validateActivePlayers() {
    if (!state.strikerId || !state.nonStrikerId || !state.bowlerId) {
        alert("Please select Striker, Non-Striker, and Bowler to continue scoring.");
        return false;
    }
    return true;
}

// --------- UI Rendering ---------

function render() {
    // Top Scoreboard
    els.totalRuns.textContent = state.totalRuns;
    els.totalWickets.textContent = state.totalWickets;
    els.totalOvers.textContent = formatOvers(state.totalBalls);
    
    const oversBowled = state.totalBalls / 6 || 1; 
    els.runRate.textContent = (state.totalRuns / oversBowled).toFixed(2);

    // Striker
    if (state.strikerId) {
        const p = state.batterStats[state.strikerId];
        els.strikerName.textContent = p.name;
        els.strikerRuns.textContent = p.runs;
        els.strikerBalls.textContent = p.balls;
        document.getElementById('striker-row').classList.add('active');
        document.getElementById('non-striker-row').classList.remove('active');
    } else {
        els.strikerName.textContent = 'Select Striker';
        els.strikerRuns.textContent = '0';
        els.strikerBalls.textContent = '0';
    }

    // Non-Striker
    if (state.nonStrikerId) {
        const p = state.batterStats[state.nonStrikerId];
        els.nonStrikerName.textContent = p.name;
        els.nonStrikerRuns.textContent = p.runs;
        els.nonStrikerBalls.textContent = p.balls;
    } else {
        els.nonStrikerName.textContent = 'Select Non-Striker';
        els.nonStrikerRuns.textContent = '0';
        els.nonStrikerBalls.textContent = '0';
    }

    // Bowler
    if (state.bowlerId) {
        const b = state.bowlerStats[state.bowlerId];
        els.bowlerName.textContent = b.name;
        els.bowlerOvers.textContent = formatOvers(b.balls);
        els.bowlerRuns.textContent = b.runs;
        els.bowlerWickets.textContent = b.wickets;
    } else {
        els.bowlerName.textContent = 'Select Bowler';
        els.bowlerOvers.textContent = '0.0';
        els.bowlerRuns.textContent = '0';
        els.bowlerWickets.textContent = '0';
    }

    // Recent Balls
    els.recentBalls.innerHTML = '';
    if (state.currentOverBalls.length === 0) {
        els.recentBalls.innerHTML = '<span class="text-muted" style="font-size: 0.9rem; padding: 0.5rem;">Start bowling...</span>';
    } else {
        state.currentOverBalls.forEach(b => {
            const span = document.createElement('span');
            span.className = 'ball-circle';
            if (b === 'W') span.classList.add('w');
            if (b === '4') span.classList.add('four');
            if (b === '6') span.classList.add('six');
            span.textContent = b;
            els.recentBalls.appendChild(span);
        });
    }

    // Target (if 2nd Innings)
    if (state.innings === 2) {
        els.targetScore.style.color = 'var(--text-primary)';
        els.targetScore.textContent = state.target;
        
        const remRuns = state.target - state.totalRuns;
        const remBalls = (activeMatch.overs * 6) - state.totalBalls;
        if (remBalls > 0) {
            document.getElementById('req-run-rate').textContent = ((remRuns / remBalls) * 6).toFixed(2);
            document.getElementById('req-run-rate').style.color = 'var(--warning)';
        }

        // Check Win Condition
        if (state.totalRuns >= state.target) {
            alert(`Match Over! ${teamBatting.name} wins!`);
            handleMatchEnd();
        }
    }
}

// --------- Modals & Selections ---------

function openPlayerSelect(role) {
    selectingRole = role;
    const select = document.getElementById('player-select');
    select.innerHTML = '<option value="">-- Choose Player --</option>';

    let availablePlayers = [];
    
    if (role === 'striker' || role === 'non-striker') {
        document.getElementById('modal-title').textContent = `Select ${role === 'striker' ? 'Striker' : 'Non-Striker'}`;
        // List batters who are yet-to-bat, exclude currently selected
        teamBatting.players.forEach(p => {
            if (state.batterStats[p.id].status === 'yet-to-bat' && 
                state.strikerId !== p.id && 
                state.nonStrikerId !== p.id) {
                availablePlayers.push(p);
            }
        });
    } else if (role === 'bowler') {
        document.getElementById('modal-title').textContent = `Select Bowler`;
        // List bowling team players
        teamBowling.players.forEach(p => {
            if (state.bowlerId !== p.id) {
                availablePlayers.push(p);
            }
        });
    }

    availablePlayers.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name;
        select.appendChild(opt);
    });

    els.playerModal.classList.add('active');
}

function selectPlayer() {
    const pId = document.getElementById('player-select').value;
    if (!pId) return;

    if (selectingRole === 'striker') {
        state.strikerId = pId;
        state.batterStats[pId].status = 'batting';
    } else if (selectingRole === 'non-striker') {
        state.nonStrikerId = pId;
        state.batterStats[pId].status = 'batting';
    } else if (selectingRole === 'bowler') {
        state.bowlerId = pId;
    }

    els.playerModal.classList.remove('active');
    render();
}

function closePlayerModal() {
    els.playerModal.classList.remove('active');
}

// --------- Transitions ---------

function handleInningsEnd() {
    alert(`End of 1st Innings! ${teamBatting.name} scored ${state.totalRuns}/${state.totalWickets}`);
    
    if (state.innings === 1) {
        // Save first innings data
        activeMatch.innings1Data = JSON.parse(JSON.stringify(state));
        
        // Reset state for 2nd innings
        state.target = state.totalRuns + 1;
        state.innings = 2;
        state.totalRuns = 0;
        state.totalWickets = 0;
        state.totalBalls = 0;
        state.strikerId = null;
        state.nonStrikerId = null;
        state.bowlerId = null;
        state.currentOverBalls = [];
        
        // Swap teams
        const temp = teamBatting;
        teamBatting = teamBowling;
        teamBowling = temp;

        document.getElementById('innings-status').textContent = '2nd Innings';
        document.getElementById('match-title').textContent = `${teamBatting.name} vs ${teamBowling.name}`;

        // Reset stats containers
        state.batterStats = {};
        state.bowlerStats = {};
        teamBatting.players.forEach(p => {
            state.batterStats[p.id] = { name: p.name, runs: 0, balls: 0, status: 'yet-to-bat' };
        });
        teamBowling.players.forEach(p => {
            state.bowlerStats[p.id] = { name: p.name, balls: 0, runs: 0, wickets: 0 };
        });

        alert(`Target for ${teamBatting.name} is ${state.target}. Please select new batters and bowlers.`);
        render();
    } else {
        alert(`Match Over! ${teamBowling.name} wins!`);
        handleMatchEnd();
    }
}

function handleMatchEnd() {
    activeMatch.innings2Data = JSON.parse(JSON.stringify(state));
    activeMatch.status = 'completed';
    Store.saveMatch(activeMatch);
    Store.clearActiveMatchId();
    window.location.href = `scorecard.html?id=${activeMatch.id}`;
}

function endMatch() {
    if(confirm("Are you sure you want to end this match prematurely?")) {
        handleMatchEnd();
    }
}

// Bootstrap
document.addEventListener('DOMContentLoaded', init);

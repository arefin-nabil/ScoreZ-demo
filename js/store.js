/**
 * ScoreZ Store
 * A LocalStorage wrapper for data persistence.
 */
const Store = {
    // Core wrappers
    get(key, defaultValue = null) {
        try {
            const data = localStorage.getItem(key);
            return data ? JSON.parse(data) : defaultValue;
        } catch (e) {
            console.error('Error reading from localStorage', e);
            return defaultValue;
        }
    },

    set(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch (e) {
            console.error('Error writing to localStorage', e);
        }
    },

    // --- Teams API ---
    getTeams() {
        return this.get('scorez_teams', []);
    },

    getTeam(id) {
        const teams = this.getTeams();
        return teams.find(t => t.id === id);
    },

    saveTeam(team) {
        const teams = this.getTeams();
        if (!team.id) {
            team.id = 'team_' + Date.now().toString(36) + Math.random().toString(36).substr(2);
            team.createdAt = new Date().toISOString();
        }
        
        // Ensure team has a players array
        if (!team.players) team.players = [];

        const existingIndex = teams.findIndex(t => t.id === team.id);
        if (existingIndex >= 0) {
            teams[existingIndex] = team;
        } else {
            teams.push(team);
        }
        this.set('scorez_teams', teams);
        return team;
    },
    
    deleteTeam(id) {
        const teams = this.getTeams();
        const filtered = teams.filter(t => t.id !== id);
        this.set('scorez_teams', filtered);
    },

    // --- Matches API ---
    getMatches() {
        return this.get('scorez_matches', []);
    },
    
    getMatch(id) {
        const matches = this.getMatches();
        return matches.find(m => m.id === id);
    },

    saveMatch(match) {
        const matches = this.getMatches();
        if (!match.id) {
            match.id = 'match_' + Date.now().toString(36) + Math.random().toString(36).substr(2);
            match.createdAt = new Date().toISOString();
        }
        const existingIndex = matches.findIndex(m => m.id === match.id);
        if (existingIndex >= 0) {
            matches[existingIndex] = match;
        } else {
            matches.push(match);
        }
        this.set('scorez_matches', matches);
        return match;
    },
    
    // --- Active Match Engine ---
    getActiveMatchId() {
        return this.get('scorez_active_match_id', null);
    },

    setActiveMatchId(matchId) {
        this.set('scorez_active_match_id', matchId);
    },
    
    clearActiveMatchId() {
        localStorage.removeItem('scorez_active_match_id');
    },
    
    getActiveMatch() {
        const id = this.getActiveMatchId();
        if (!id) return null;
        return this.getMatch(id);
    }
};

window.Store = Store;

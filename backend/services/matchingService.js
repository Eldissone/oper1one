const db = require('../config/database');

class MatchingService {
  // 🎯 Calcular pontuação de match entre mentorado e mentor
  static async calculateMatchScore(menteeId, mentorId) {
    try {
      // Buscar dados do mentorado
      const menteeQuery = `
        SELECT u.*, mg.sector as goal_sector, mg.description as goal_description
        FROM users u
        LEFT JOIN mentorship_goals mg ON u.id = mg.user_id AND mg.status = 'active'
        WHERE u.id = $1
      `;
      const menteeResult = await db.query(menteeQuery, [menteeId]);
      const mentee = menteeResult.rows[0];

      // Buscar dados do mentor
      const mentorQuery = `
        SELECT u.*, mp.*
        FROM users u
        JOIN mentor_profiles mp ON u.id = mp.user_id
        WHERE u.id = $1
      `;
      const mentorResult = await db.query(mentorQuery, [mentorId]);
      const mentor = mentorResult.rows[0];

      if (!mentee || !mentor) return 0;

      let score = 0;

      // 1. Match de Setor (Peso: 40)
      if (mentee.goal_sector === mentor.sector) {
        score += 40;
      } else if (this.areSectorsCompatible(mentee.goal_sector, mentor.sector)) {
        score += 20;
      }

      // 2. Match de Palavras-chave (Peso: 30)
      const menteeText = (mentee.goal_description + ' ' + (mentee.bio || '')).toLowerCase();
      const mentorText = (mentor.specialization + ' ' + (mentor.bio || '') + ' ' + JSON.stringify(mentor.expertise_areas || [])).toLowerCase();
      
      const keywords = this.extractKeywords(menteeText);
      let keywordMatches = 0;
      
      keywords.forEach(word => {
        if (mentorText.includes(word)) keywordMatches++;
      });

      // Normalizar match de keywords (até 30 pontos)
      score += Math.min(keywordMatches * 5, 30);

      // 3. Match de Experiência/Nível (Peso: 20)
      // Se mentor tem muita experiência, pontua mais
      if (mentor.experience_years > 5) score += 20;
      else if (mentor.experience_years > 2) score += 10;

      // 4. Rating do Mentor (Peso: 10)
      const rating = parseFloat(mentor.rating) || 0;
      score += (rating / 5) * 10;

      return Math.min(Math.round(score), 100);

    } catch (error) {
      console.error('Erro ao calcular match:', error);
      return 0;
    }
  }

  // Verificar compatibilidade entre setores
  static areSectorsCompatible(sector1, sector2) {
    const map = {
      'FIN': ['BIZ', 'TECH'],
      'TECH': ['FIN', 'BIZ', 'AGRO'],
      'BIZ': ['FIN', 'TECH', 'AGRO'],
      'AGRO': ['BIZ', 'TECH']
    };
    return map[sector1]?.includes(sector2);
  }

  // Extrair palavras-chave simples
  static extractKeywords(text) {
    if (!text) return [];
    const stopWords = ['de', 'a', 'o', 'que', 'e', 'do', 'da', 'em', 'um', 'para', 'com', 'não', 'uma', 'os', 'no', 'se', 'na', 'por', 'mais', 'as', 'dos', 'como', 'mas', 'ao', 'ele', 'das'];
    return text.split(/\s+/)
      .map(w => w.replace(/[.,;!?()]/g, '').toLowerCase())
      .filter(w => w.length > 3 && !stopWords.includes(w));
  }

  // Encontrar melhores mentores para um mentorado
  static async findMatchesForMentee(menteeId, limit = 5) {
    try {
      // 1. Buscar todos os mentores ativos
      const mentorsQuery = `
        SELECT u.id, u.first_name, u.last_name, mp.sector, mp.specialization
        FROM users u
        JOIN mentor_profiles mp ON u.id = mp.user_id
        WHERE u.role = 'mentor' AND u.status = 'active'
      `;
      const mentorsResult = await db.query(mentorsQuery);
      const mentors = mentorsResult.rows;

      // 2. Calcular score para cada um
      const scoredMentors = await Promise.all(mentors.map(async (mentor) => {
        const score = await this.calculateMatchScore(menteeId, mentor.id);
        return { ...mentor, match_score: score };
      }));

      // 3. Ordenar e retornar top N
      return scoredMentors
        .sort((a, b) => b.match_score - a.match_score)
        .slice(0, limit);

    } catch (error) {
      console.error('Erro ao buscar matches:', error);
      return [];
    }
  }
}

module.exports = MatchingService;

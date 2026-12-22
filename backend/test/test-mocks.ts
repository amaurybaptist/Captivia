export const mockCacheService = {
  get: jest.fn(),
  getStale: jest.fn(),
  set: jest.fn(),
  has: jest.fn(),
  clear: jest.fn(),
  clearKey: jest.fn(),
  getCacheSize: jest.fn(),
};

export const mockGbifService = {
  searchSpecies: jest.fn(),
  getSpecies: jest.fn(),
  matchSpecies: jest.fn(),
  getVernacularNames: jest.fn(),
  getMedia: jest.fn(),
};

export const mockTransformerService = {
  transformSearchResults: jest.fn(),
  transformSpecies: jest.fn(),
  transformMedia: jest.fn(),
};

export const mockFilterService = {
  applyFilters: jest.fn(),
  buildGbifQuery: jest.fn(),
};

export const mockSpeciesProfileService = {
  searchFromProfile: jest.fn(),
  getBySpeciesId: jest.fn(),
  getScientificName: jest.fn(),
};

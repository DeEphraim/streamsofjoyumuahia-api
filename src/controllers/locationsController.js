const { getCountries, getStatesOfCountry, getCitiesOfState } = require('@countrystatecity/countries');
const NaijaStates = require('naija-state-local-government');

// Get all countries
const getAllCountries = async (req, res) => {
  try {
    const countries = await getCountries();
    const formatted = countries.map(c => ({
      label: `${c.emoji || ''} ${c.name}`.trim(),
      value: c.iso2,
      flag: c.emoji,
      name: c.name
    }));
    res.json({ ok: true, countries: formatted });
  } catch (error) {
    console.error('Error fetching countries:', error);
    res.status(500).json({ ok: false, error: 'Failed to fetch countries' });
  }
};

// Get states of a country
const getStates = async (req, res) => {
  try {
    const { countryCode } = req.params;
    if (!countryCode) {
      return res.status(400).json({ ok: false, error: 'Country code required' });
    }

    const states = await getStatesOfCountry(countryCode.toUpperCase());
    const formatted = states.map(s => ({
      label: s.name,
      value: s.iso2 || s.name,
      name: s.name
    }));
    res.json({ ok: true, states: formatted });
  } catch (error) {
    console.error('Error fetching states:', error);
    res.status(500).json({ ok: false, error: 'Failed to fetch states' });
  }
};

// Get cities of a state
const getCities = async (req, res) => {
  try {
    const { countryCode, stateCode } = req.params;
    if (!countryCode || !stateCode) {
      return res.status(400).json({ ok: false, error: 'Country code and state code required' });
    }

    const cities = await getCitiesOfState(countryCode.toUpperCase(), stateCode);
    const formatted = cities.map(c => ({
      label: c.name,
      value: c.name,
      name: c.name
    }));
    res.json({ ok: true, cities: formatted });
  } catch (error) {
    console.error('Error fetching cities:', error);
    res.status(500).json({ ok: false, error: 'Failed to fetch cities' });
  }
};

// Get LGAs for a Nigerian state
const getLGAs = async (req, res) => {
  try {
    const { stateName } = req.params;
    if (!stateName) {
      return res.status(400).json({ ok: false, error: 'State name required' });
    }

    const stateData = NaijaStates.lgas(stateName);
    if (!stateData || !stateData.lgas) {
      return res.status(404).json({ ok: false, error: 'State not found or no LGAs available' });
    }

    const formatted = stateData.lgas.map(lga => ({
      label: lga,
      value: lga,
      name: lga
    }));
    res.json({ ok: true, lgas: formatted });
  } catch (error) {
    console.error('Error fetching LGAs:', error);
    res.status(500).json({ ok: false, error: 'Failed to fetch LGAs' });
  }
};

// Search locations (for suggestions)
const searchLocations = async (req, res) => {
  try {
    const { type, query, country, state } = req.query;

    if (!type) {
      return res.status(400).json({ ok: false, error: 'Type required' });
    }

    let results = [];
    const searchQuery = query ? query.toLowerCase() : '';

    switch (type) {
      case 'state':
        if (!country) {
          return res.status(400).json({ ok: false, error: 'Country required for state search' });
        }
        const states = await getStatesOfCountry(country.toUpperCase());
        results = states
          .filter(s => !searchQuery || s.name.toLowerCase().includes(searchQuery))
          .map(s => ({
            label: s.name,
            // Use name as value to support NaijaStates LGA lookup which likely expects state names, 
            // and it's generally safer for display-based dependent fields.
            value: s.name,
            name: s.name
          }));
        break;

      case 'city':
      case 'locality_postalcode':
        // Map locality_postalcode to cities for now as we don't have a granular town API
        if (!country || !state) {
          // If state is missing, we can't fetch cities efficiently or at all with current lib
          return res.status(400).json({ ok: false, error: 'Country and state required for city/locality search' });
        }
        // State here is expected to be the ISO code for getCitiesOfState usually?
        // Wait, getCitiesOfState expects (countryCode, stateCode). 
        // We changed 'state' value to be 'name' above.
        // We need to find the stateCode matching the name if strict ISO is needed.
        // However, looking at 'getStatesOfCountry' output, it has isoCode.
        // If the frontend sends the Name, we might need to find the code.

        // Let's first fetch states to find the code if 'state' param is a name.
        const allStates = await getStatesOfCountry(country.toUpperCase());
        const stateObj = allStates.find(s => s.name.toLowerCase() === state.toLowerCase() || s.iso2 === state);
        const stateCode = stateObj ? stateObj.iso2 : state;

        const cities = await getCitiesOfState(country.toUpperCase(), stateCode);
        results = cities
          .filter(c => !searchQuery || c.name.toLowerCase().includes(searchQuery))
          .map(c => ({
            label: c.name,
            value: c.name,
            name: c.name
          }));
        break;

      case 'lga':
        if (!state) {
          return res.status(400).json({ ok: false, error: 'State required for LGA search' });
        }
        // NaijaStates works with State Names.
        const stateData = NaijaStates.lgas(state);
        if (stateData && stateData.lgas) {
          results = stateData.lgas
            .filter(lga => !searchQuery || lga.toLowerCase().includes(searchQuery))
            .map(lga => ({
              label: lga,
              value: lga,
              name: lga
            }));
        }
        break;

      default:
        return res.status(400).json({ ok: false, error: 'Invalid type' });
    }

    res.json({ ok: true, suggestions: results });
  } catch (error) {
    console.error('Error searching locations:', error);
    res.status(500).json({ ok: false, error: 'Failed to search locations' });
  }
};

module.exports = {
  getAllCountries,
  getStates,
  getCities,
  getLGAs,
  searchLocations
};
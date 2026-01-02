const express = require('express');
const router = express.Router();
const {
  getAllCountries,
  getStates,
  getCities,
  getLGAs,
  searchLocations
} = require('../controllers/locationsController');

// Get all countries
router.get('/countries', getAllCountries);

// Get states of a country
router.get('/countries/:countryCode/states', getStates);

// Get cities of a state
router.get('/countries/:countryCode/states/:stateCode/cities', getCities);

// Get LGAs of a Nigerian state
router.get('/states/:stateName/lgas', getLGAs);

// Search locations (for suggestions)
router.get('/search', searchLocations);

module.exports = router;
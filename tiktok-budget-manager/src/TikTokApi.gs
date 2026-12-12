/**
 * TikTokApi.gs
 * Thin wrapper around the TikTok Marketing API v1.3 endpoints the tool uses.
 * Docs: https://business-api.tiktok.com/portal/docs
 */

function tiktokRequest_(method, path, params) {
  var token = getRequiredProperty_(CONFIG.ACCESS_TOKEN_PROPERTY);
  var url = CONFIG.API_BASE_URL + path;
  var options = {
    method: method,
    muteHttpExceptions: true,
    headers: { 'Access-Token': token }
  };

  if (method === 'get') {
    url += '?' + Object.keys(params).map(function (k) {
      var v = params[k];
      return encodeURIComponent(k) + '=' + encodeURIComponent(typeof v === 'object' ? JSON.stringify(v) : v);
    }).join('&');
  } else {
    options.contentType = 'application/json';
    options.payload = JSON.stringify(params);
  }

  var response = UrlFetchApp.fetch(url, options);
  var body = JSON.parse(response.getContentText());
  if (response.getResponseCode() !== 200 || body.code !== 0) {
    throw new Error('TikTok API ' + path + ' failed: ' + (body.message || response.getResponseCode()) + ' (request_id ' + body.request_id + ')');
  }
  return body.data;
}

/** Active campaigns with their daily budgets and creation time. */
function fetchCampaigns_(advertiserId) {
  var campaigns = [];
  var page = 1;
  var totalPages = 1;
  do {
    var data = tiktokRequest_('get', '/campaign/get/', {
      advertiser_id: advertiserId,
      fields: ['campaign_id', 'campaign_name', 'budget', 'budget_mode', 'operation_status', 'create_time'],
      filtering: { primary_status: 'STATUS_DELIVERY_OK' },
      page: page,
      page_size: 100
    });
    campaigns = campaigns.concat(data.list || []);
    totalPages = (data.page_info && data.page_info.total_page) || 1;
    page++;
  } while (page <= totalPages);

  // Only daily-budget campaigns can be managed by a daily rule.
  return campaigns.filter(function (c) { return c.budget_mode === 'BUDGET_MODE_DAY'; });
}

/** Campaign-level spend, conversions and ROAS over a date range (YYYY-MM-DD). */
function fetchCampaignReport_(advertiserId, startDate, endDate) {
  var m = CONFIG.METRICS;
  var rows = [];
  var page = 1;
  var totalPages = 1;
  do {
    var data = tiktokRequest_('get', '/report/integrated/get/', {
      advertiser_id: advertiserId,
      report_type: 'BASIC',
      data_level: 'AUCTION_CAMPAIGN',
      dimensions: ['campaign_id'],
      metrics: [m.spend, m.conversions, m.roas],
      start_date: startDate,
      end_date: endDate,
      page: page,
      page_size: 1000
    });
    rows = rows.concat(data.list || []);
    totalPages = (data.page_info && data.page_info.total_page) || 1;
    page++;
  } while (page <= totalPages);

  var byId = {};
  rows.forEach(function (r) {
    var spend = Number(r.metrics[m.spend]) || 0;
    byId[r.dimensions.campaign_id] = {
      spend: spend,
      conversions: Number(r.metrics[m.conversions]) || 0,
      revenue: spend * (Number(r.metrics[m.roas]) || 0)
    };
  });
  return byId;
}

function updateCampaignBudget_(advertiserId, campaignId, newBudget) {
  return tiktokRequest_('post', '/campaign/update/', {
    advertiser_id: advertiserId,
    campaign_id: campaignId,
    budget: newBudget
  });
}

function pauseCampaign_(advertiserId, campaignId) {
  return tiktokRequest_('post', '/campaign/status/update/', {
    advertiser_id: advertiserId,
    campaign_ids: [campaignId],
    operation_status: 'DISABLE'
  });
}

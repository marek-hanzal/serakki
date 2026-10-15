# The provider reads STRIPE_API_KEY, mapped from SOPS STRIPE_SECRET_KEY by app plan/apply.
# Products, prices and webhooks follow the offer and the API's payment handler.
provider "stripe" {}

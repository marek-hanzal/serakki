resource "random_password" "auth_session" {
  length  = 64
  special = false
}

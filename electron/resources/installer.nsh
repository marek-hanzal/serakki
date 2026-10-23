!macro customHeader
  # Separate editions by app ID while retaining the shared application package name.
  !undef APP_FILENAME
  !define APP_FILENAME "${APP_ID}"
!macroend

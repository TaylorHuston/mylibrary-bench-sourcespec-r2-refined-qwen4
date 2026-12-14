Feature: Health check
  As an operator of MyLibrary
  I want a simple readiness signal
  So that I can tell when the app and its database are usable

  Rule: The readiness check is always available without signing in

    Scenario: The application reports readiness when healthy
      Given the application is running
      When the readiness check is requested
      Then the application reports that it is healthy

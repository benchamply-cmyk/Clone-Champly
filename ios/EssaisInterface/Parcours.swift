import XCTest

final class Parcours: XCTestCase {
    func testSansMacNiReseau() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-essai"]
        app.launch()

        app.buttons["Ajouter une tâche"].tap()
        let titre = app.textFields["Que faut-il faire ?"].exists ? app.textFields["Que faut-il faire ?"] : app.textViews.firstMatch
        titre.tap()
        titre.typeText("Appeler Lea")
        app.buttons["Ajouter"].tap()
        XCTAssertTrue(app.staticTexts["Appeler Lea"].waitForExistence(timeout: 5))
        app.buttons["Terminer « Appeler Lea »"].tap()
        XCTAssertTrue(app.staticTexts["Aucune tâche ouverte"].waitForExistence(timeout: 5))

        app.tabBars.buttons["Mémoire"].tap()
        app.navigationBars.buttons["Retenir"].tap()
        let texte = app.textFields["À retenir…"].exists ? app.textFields["À retenir…"] : app.textViews.firstMatch
        texte.tap()
        texte.typeText("Le code du portail a change")
        app.buttons["Enregistrer"].tap()
        XCTAssertTrue(app.staticTexts["Le code du portail a change"].waitForExistence(timeout: 5))

        app.tabBars.buttons["Projets"].tap()
        XCTAssertTrue(app.staticTexts["Aucun projet"].waitForExistence(timeout: 5))
        app.tabBars.buttons["Réglages"].tap()
        XCTAssertTrue(app.staticTexts["En attente d'envoi"].waitForExistence(timeout: 5))
    }
}

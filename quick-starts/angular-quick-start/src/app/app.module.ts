import { NgModule, provideZoneChangeDetection } from "@angular/core";
import { BrowserModule } from "@angular/platform-browser";

import { AppComponent } from "./app.component";

@NgModule({
  declarations: [AppComponent],
  imports: [BrowserModule],
  providers: [provideZoneChangeDetection({ eventCoalescing: true })],
  bootstrap: [AppComponent],
})
export class AppModule {}

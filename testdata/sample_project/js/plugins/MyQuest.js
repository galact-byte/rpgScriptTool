// sample plugin
function foo() {
  // $hypmod.set("should_ignore", 1);
  $hypmod.set("大冒险出现", 5);
  if ($hypmod.get("大冒险出现") > 0) {
    $hypmod.add("大冒险出现", 1);
  }
}
/* block
$hypmod.set("block_ignore", 9);
*/

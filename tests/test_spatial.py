"""Integration tests for the companion #26 pipeline. Set EVENT_BASE for a split worktree."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image

here=Path(__file__).resolve().parents[1]
base=Path(os.environ.get("EVENT_BASE",here))
sys.path.insert(0,str(base))
import engine
engine.__path__.insert(0,str(here/"engine"))


from engine.spatial import refine_layout,route,rect,intersects,calibrate
from engine.perspective import render_effect,project
from engine.planner import plan_layout
from engine.schema import VenueInput
from engine.floorplan_renderer import generate_base_floorplan
from engine.effect_renderer import generate_demo_venue_photo
from engine.pipeline import run_staging_pipeline


class TestSpatial(unittest.TestCase):
    def test_blocked(self):
        with self.assertRaises(ValueError):
            route([[1,1],[9,9]],[(4,0,5,10)],10,10,1.8)
        path=route([[2,4],[9,4]],[(4,2,5,6)],11,10,2)
        self.assertGreater(len(path),2)
        for (x,y),(u,v) in zip(path,path[1:]):
            self.assertFalse(intersects((min(x,u)-1,min(y,v)-1,max(x,u)+1,max(y,v)+1),(4,2,5,6)))

    def test_full(self):
        with tempfile.TemporaryDirectory() as temp:
            for kind,w,d,name,theme in [
              ("indoor_hall",24,16,"江岸创意中心","青年创意发布日"),
              ("outdoor_plaza",30,20,"黎黄陂路","周末创意市集")]:
                out=Path(os.environ.get("EVENT_OUT",temp))/kind
                out.mkdir(parents=True,exist_ok=True)
                venue=VenueInput(kind,name,kind,w,d,event_theme=theme)
                venue.floorplan_path=str(generate_base_floorplan(venue,out/"plan.png"))
                src=os.environ.get("PHOTO_"+kind) or generate_demo_venue_photo(venue,out/"photo.png")
                venue.photo_path=str(src)
                with self.assertRaises(ValueError):
                    calibrate(venue.floorplan_path,5,45)
                modified=refine_layout(plan_layout(venue),out,blocked=[(w/2,1.25,w/2+.3,1.5)])
                self.assertTrue(modified.spatial_checks["moves"])
                for p in modified.points:
                    self.assertFalse(any(intersects(rect(p),b) for b in modified.spatial_checks["obstacles_m"]))
                if kind=="indoor_hall":
                    self.assertEqual(len(modified.spatial_checks["obstacles_m"]),5)
                with self.assertRaises(ValueError):
                    project(venue,modified,[[0,0],[0,1],[1,1],[1,0]])
                result=run_staging_pipeline(venue,out)
                from xml.etree import ElementTree
                ElementTree.parse(out/"06_walk.svg")
                self.assertIn("photo",result["layout"]["spatial_checks"])
                self.assertTrue(result["within_30min"])
                self.assertTrue(result["layout"]["spatial_checks"]["passed"])
                deliver=result["deliverables"]
                self.assertTrue(deliver["04_audit_passed"])
                self.assertEqual(deliver["03_bom_count"],len(result["layout"]["points"]))
                self.assertEqual(deliver["02_effect_rendering"]["engine"],"local-perspective")
                with Image.open(deliver["paths"]["effect_png"]) as im:
                    self.assertIn("示意",im.info["AI_Label"])
                    self.assertEqual(im.info["AIGC"],"true")
                print(kind,result["elapsed_seconds"],deliver["04_quotation"]["grand_total"])

if __name__=="__main__":unittest.main()
